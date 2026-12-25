'use strict';
// Owner's picks of 23 Dec 2026: the painted title ("Starry night") and the place names on the full-screen world map.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5505/ node scripts/auto/checks/title-and-names.cjs [--shots dir]
const fs = require('fs'), path = require('path'), L = require('../../acts/probe/lib.cjs');
const i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const rec = (name, ok, note) => { ok ? pass++ : fail++; console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note !== undefined ? ' -- ' + JSON.stringify(note).slice(0, 400) : ''}`); };
const save = ja => ({ version: 4, timestamp: Date.now(), playtime: 0, quizStats: {}, player: { name: 'Mika', heroColor: 'gray', locale: ja ? 'ja' : 'en', level: 5, exp: 0, expToNext: 999, hp: 60, maxHp: 60, atk: 12, def: 8, spd: 8,
  equipment: { weapon: null, armor: null, shield: null, helmet: null, accessory: null }, inventory: [], gold: 50, storyFlags: { 'intro.done': true, 'acts.geo2': true, 'elder.gaveMap': true, 'compass.visited.millbrook': true }, activeQuests: [], completedQuests: [],
  questProgress: {}, timerEnabled: true, quizDifficulty: '1', soundEnabled: false, masterVolume: 0, kanjiMode: ja, position: { mapId: 'overworld', x: 69, y: 262, floor: 1 } } });
(async () => {
  const o = await L.launch({ dpr: 2 }), page = o.page;
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const title = () => page.evaluate(() => { const a = document.querySelector('#qok-ui .t-art'), r = a && a.getBoundingClientRect(), b = document.querySelector('[data-act="titleSlots"]').getBoundingClientRect(), n = document.querySelector('.title-name').getBoundingClientRect();
    return { art: !!a, on: !!document.querySelector('.t-screen.art.on'), box: !!document.querySelector('.t-hero'), fills: !!r && r.width >= innerWidth - 1 && r.height >= innerHeight - 1, start: b.top > innerHeight * .66 && b.bottom < innerHeight, name: n.bottom < innerHeight * .3 }; });
  try {
    for (const [w, h] of [[390, 844], [375, 667], [440, 956]]) { await page.setViewportSize({ width: w, height: h }); await page.goto(L.URL_, { waitUntil: 'load' }); await L.toTitle(page); await page.waitForTimeout(700); const t = await title(); await shot(`title-${w}`);
      rec(`title at ${w}x${h}: the painting fills the screen, name above her, Start below`, t.on && t.fills && !t.box && t.start && t.name, t); }
    await page.setViewportSize({ width: 390, height: 844 });
    // a phone's safe areas: ui-overhaul.js measureSafeArea() pads #qok-ui by them, and the painting must still reach every edge
    for (const [pt, pl, pr] of [[62, 0, 0], [0, 59, 59]]) { const t = await page.evaluate(([pt, pl, pr]) => { const u = document.getElementById('qok-ui'); u.style.paddingTop = pt + 'px'; u.style.paddingLeft = pl + 'px'; u.style.paddingRight = pr + 'px';
        const r = document.querySelector('#qok-ui .t-art').getBoundingClientRect(), n = document.querySelector('#qok-ui .title-name').getBoundingClientRect(); return { box: [r.left, r.top, r.right, r.bottom], w: innerWidth, h: innerHeight, name: n.top }; }, [pt, pl, pr]);
      await shot(`title-inset-${pt}-${pl}`); rec(`title with ${pt} px above and ${pl} px at the sides kept clear: the painting still fills the screen`, t.box[0] <= 0 && t.box[1] <= 0 && t.box[2] >= t.w && t.box[3] >= t.h && t.name >= pt, t); }
    await page.evaluate(() => localStorage.setItem('qok-title-art', '0')); await page.reload({ waitUntil: 'load' }); await L.toTitle(page); await page.waitForTimeout(500); let t = await title(); rec('qok-title-art=0: the old title', !t.art && t.box, t);
    await page.route('**/title-stars.webp', r => r.abort()); await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'load' }); await L.toTitle(page); await page.waitForTimeout(500); t = await title(); rec('the picture cannot load: the old title', !t.art && t.box, t); await page.unroute('**/title-stars.webp');
    for (const ja of [false, true]) {
      await L.bootSave(page, save(ja), { settle: 800 });
      for (let k = 0; k < 3 && await page.evaluate(() => window.__QOK_AUTOMAP__.mode()) !== 'full'; k++) { const b = await page.locator('#qfh-map').boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(600); }
      let n = await page.evaluate(() => window.__QOK_AUTOMAP__.names()); rec(`${ja ? 'Japanese' : 'English'}: only the place she has seen is named`, n.length === 1 && n[0].text === (ja ? 'グリーンホロウ村' : 'Greenhollow Village'), n);
      // walk the explored circle over every door of the world (as the engine does, one step at a time)
      const doors = await page.evaluate(() => { const o = []; for (let y = 0; y < 400; y++) for (let x = 0; x < 320; x++) { const id = window.__QOK_PLACE_AT__(x, y); if (id) o.push([x, y, id]); } return o; });
      await page.keyboard.press('Escape');
      for (const [x, y] of doors) await page.evaluate(([x, y]) => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), X = w.heroTileX, Y = w.heroTileY; const t = setInterval(() => { w.heroTileX = x; w.heroTileY = y; }, 4); const A = window.__QOK_AUTOMAP__, t0 = Date.now();      // until the map has really marked the place as seen
        return new Promise(f => { const q = setInterval(() => { const c = A.cells(A.key()); if (!(c && c.cells.includes(y * c.w + x)) && Date.now() - t0 < 4000) return; clearInterval(q); clearInterval(t); w.heroTileX = X; w.heroTileY = Y; f(); }, 60); }); }, [x, y]);
      for (let k = 0; k < 4 && await page.evaluate(() => window.__QOK_AUTOMAP__.mode()) !== 'full'; k++) { const b = await page.locator('#qfh-map').boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(600); }
      n = await page.evaluate(() => window.__QOK_AUTOMAP__.names()); await shot(`names-${ja ? 'ja' : 'en'}`);
      const ids = [...new Set(doors.map(d => d[2]))], miss = ids.filter(q => !n.some(a => a.id === q)), hit = n.filter((a, i) => n.some((b, j) => j > i && a.box[0] < b.box[0] + b.box[2] && b.box[0] < a.box[0] + a.box[2] && a.box[1] < b.box[1] + b.box[3] && b.box[1] < a.box[1] + a.box[3]));
      rec(`${ja ? 'Japanese' : 'English'}: every place found is named, no two names overlap, none leaves the screen`, n.length > 30 && !miss.length && !hit.length && n.every(a => a.box[0] >= 0 && a.box[0] + a.box[2] <= 390), { names: n.length, places: ids.length, miss, hit });
      rec(`${ja ? 'Japanese' : 'English'}: one gold label, on the next stop`, n.filter(a => a.next).length === 1 && n[0].id === 'portSapphire' && n[0].next, n[0]);
    }
  } catch (e) { rec('ran to the end', false, String(e && e.stack || e)); }
  console.log(`title-and-names: ${pass + fail} checks, ${fail} FAIL`); try { await o.browser.close(); } catch (e) {} process.exit(fail ? 1 : 0);
})();
