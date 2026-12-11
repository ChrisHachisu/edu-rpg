'use strict';
// Headless probe helpers for the Acts 2-5 runtime (cloud: Playwright + Chromium/SwiftShader).
//   NODE_PATH=/opt/node-tools/node_modules node scripts/acts/probe/<probe>.cjs
// Environment: PROBE_URL (default http://127.0.0.1:5182/), PROBE_OUT (default ./probe-out).
// One Chromium at a time; every probe is a short run that writes JSON + screenshots.
const fs = require('fs'), path = require('path');
let chromium;
try { chromium = require('playwright').chromium; } catch (e) { chromium = require('playwright-core').chromium; }
const URL_ = process.env.PROBE_URL || 'http://127.0.0.1:5182/';
const OUT = process.env.PROBE_OUT || path.resolve('probe-out');
fs.mkdirSync(OUT, { recursive: true });

function save(o = {}) {
  const { mapId = 'overworld', x = 80, y = 262, floor = 1, flags = {}, inventory: inv0 = [{ itemId: 'herb', quantity: 5 }], activeQuests = [], completedQuests = [], locale = 'en', kanjiMode = false } = o;
  const inventory = inv0.map(i => ({ ...i }));
  // A seeded save must be one the game could have written: a beaten boss's story item is in the bag.
  // Otherwise the old-save repair in battle-recovery.js hands the items over with message boxes on load.
  const F = { 'intro.done': true, 'acts.geo2': true, ...flags }, has = id => inventory.some(i => i.itemId === id), eq = o.equipment || {};
  const need = (id, n = 1) => { if (!has(id) && !Object.values(eq).includes(id)) inventory.push({ itemId: id, quantity: n }); };
  if (F['boss.sandGolem.defeated'] && !F['boss.lavaWyrm.defeated']) need('flameCloak');
  if (F['boss.stormHarpy.defeated'] && !F['canyon.windCleared']) need('windbreakerStone');
  for (const [b, id] of [['swordWraith', 'excalibur'], ['celestialGuardian', 'aegisOfDawn'], ['stormSentinel', 'galeShield'], ['frostMonarch', 'crownOfWisdom']]) if (F[`boss.${b}.defeated`]) need(id);
  if (!F['boss.demonKing.defeated'] && !has('crystalOfKnowledge')) { const n = ['serpent', 'stormHarpy', 'dragon', 'sandGolem', 'flameTitan'].filter(b => F[`boss.${b}.defeated`]).length; if (n) need('shadowCrystal', n); }
  // ...and the story quests that end by themselves with a boss (acts-runtime.js AUTO_END) are done, or they end one
  // after another in message boxes while a probe is trying to test something else.
  const done = completedQuests.slice(), q = id => { if (!done.includes(id) && !activeQuests.includes(id)) done.push(id); };
  if (o.autoQuests !== false && Object.keys(F).some(k => /^boss\..*\.defeated$/.test(k) && F[k])) {   // autoQuests: false leaves them open (the quest check's own subject)
    for (const [b, id] of [['serpent', 'crystalCaveGate'], ['stormHarpy', 'stormPass'], ['dragon', 'shadowGate'], ['sandGolem', 'desertGate'], ['lavaWyrm', 'magmaPath'], ['flameTitan', 'volcanicGate']]) if (F[`boss.${b}.defeated`]) q(id);
    if (['swordWraith', 'celestialGuardian', 'stormSentinel', 'frostMonarch'].every(b => F[`boss.${b}.defeated`])) q('portalRelics');
  }
  return { version: 4, timestamp: Date.now(), player: { name: 'Probe', heroColor: 'gray', level: 50, exp: 0, expToNext: 100,
    hp: 9999, maxHp: 9999, atk: 9999, def: 9999, spd: 999,
    equipment: { weapon: null, armor: null, shield: null, helmet: null, accessory: null }, inventory, gold: 5000,
    position: { mapId, x, y, floor }, storyFlags: { 'intro.done': true, 'acts.geo2': true, ...flags }, activeQuests, completedQuests: done, questProgress: {},
    timerEnabled: false, quizDifficulty: '3', locale, soundEnabled: false, masterVolume: 0, kanjiMode }, playtime: 0, quizStats: {} };
}
const BOSSES = ['giantToad', 'serpent', 'stormHarpy', 'phantomStag', 'dragon', 'sandWyrm', 'banditKing', 'pharaoh', 'magmaGolem',
  'obsidianKnight', 'forgeTitan', 'demonGeneral', 'voidHerald'];
const allFlags = () => Object.fromEntries(BOSSES.map(b => [`boss.${b}.defeated`, true]));

async function launch({ dpr = 1, storage = {}, video = null } = {}) {   // video: a directory to record the page into (WebM, on ctx.close())
  const browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true,
    ...(video ? { recordVideo: { dir: video, size: { width: 390, height: 844 } } } : {}) });
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; });
  ctx.setDefaultTimeout(60000);
  const page = await ctx.newPage(); const errors = [], requests = [];
  page.on('pageerror', e => errors.push({ t: 'pageerror', m: e.message }));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push({ t: 'console', m: m.text().slice(0, 300) }); });
  page.on('response', r => { if (r.status() >= 400) errors.push({ t: 'http' + r.status(), m: r.url() }); });
  page.on('request', r => requests.push(r.url()));
  return { browser, ctx, page, errors, requests, storage };
}
async function toTitle(page) {
  await page.waitForFunction(() => !!window.__PHASER_GAME__, { timeout: 90000 });
  await page.evaluate(() => { const g = window.__PHASER_GAME__; if (g.scene.isActive('BootScene')) { g.scene.start('TitleScene'); g.scene.stop('BootScene'); } });
  await page.waitForFunction(() => { const g = window.__PHASER_GAME__, t = g && g.scene.getScene('TitleScene'); return t && g.scene.isActive('TitleScene') && t.menuItems && t.menuItems.length > 0; }, { timeout: 90000 });
  await page.waitForFunction(() => { const c = window.__QOK_COVER__; return !c || c.phase() !== 'boot'; }, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(400);
}
// Seed a v4 save (plus any extra localStorage keys, e.g. the kill switch) and Continue into it.
async function bootSave(page, s, { url = URL_, extra = {}, settle = 2500, ready = true } = {}) {
  if (process.env.PROBE_LS) extra = { ...JSON.parse(process.env.PROBE_LS), ...extra };
  // Japanese is always kanji since 2026-12-10 (the Settings row is ふりがな now): a kana save (kanjiMode false) is run in the
  // legacy kana mode the switch keeps, so the kana checks still see kana. Pass extra {'qok-kana-mode': '0'} to see such a
  // save the way a player does (kanji, with furigana).
  if (s && s.player && s.player.locale === 'ja' && !s.player.kanjiMode && extra['qok-kana-mode'] === undefined) extra = { ...extra, 'qok-kana-mode': '1' };   // e.g. PROBE_LS='{"qok-quest-repairs":"0"}' to bisect a switch
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([s, extra]) => { localStorage.clear(); localStorage.setItem('edu-rpg-save', JSON.stringify(s)); for (const k in extra) localStorage.setItem(k, extra[k]); }, [s, extra]);
  await page.reload({ waitUntil: 'load' });
  await toTitle(page);
  await page.evaluate(() => { const t = window.__PHASER_GAME__.scene.getScene('TitleScene'); const i = t.menuItems.findIndex(m => m.getData && m.getData('action') === 'continue'); if (i < 0) throw new Error('no continue'); t.selectedIndex = i; t.confirmTitle(); });
  await page.waitForFunction(() => { const g = window.__PHASER_GAME__, w = g.scene.getScene('WorldMapScene'); return w && g.scene.isActive('WorldMapScene') && w.hero && w.mapData; }, { timeout: 90000 });
  if (ready) await page.waitForFunction(() => { const T = window.__DQ_TILES__; return T && T.ready && T.ready(); }, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(settle);
  await noEncounters(page);
}
const noEncounters = page => page.evaluate(() => { try { window.__GAME_STATE__.encounterManager.onStep = () => null; } catch (e) {} });
const pos = page => page.evaluate(() => { const g = window.__PHASER_GAME__, w = g.scene.getScene('WorldMapScene'), sp = window.__DQ_TILES__ && window.__DQ_TILES__.overworldSpace;
  const ow = w.currentMapId === 'overworld';
  return { map: w.currentMapId, floor: w.currentFloor, x: w.heroTileX, y: w.heroTileY, hx: w.hero && w.hero.x, hy: w.hero && w.hero.y,
    cx: ow && sp ? sp.toCanonical(w.hero.x) / 48 : null, cy: ow && sp ? sp.toCanonical(w.hero.y) / 48 : null,
    msg: !!w.showingMessage, scenes: g.scene.getScenes(true).map(s => s.scene.key) }; });
async function shot(page, name) { const f = path.join(OUT, name + '.png'); await page.screenshot({ path: f }).catch(e => console.log('shot fail', e.message)); return f; }
async function stick(page, x, y, ms) { await page.evaluate(v => { window.__DQ_STICK__ = { x: v[0], y: v[1], m: 1 }; }, [x, y]); await page.waitForTimeout(ms); await page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }); }
// Steer the stick at a list of cell-centre waypoints (overworld cells). Runs in the page so the
// heading follows the hero every frame. Stops early when the map changes (a door fired).
async function walkCells(page, cells, { tol = 0.3, maxMs = 20000 } = {}) {
  return page.evaluate(async ({ cells, tol, maxMs }) => {
    const g = window.__PHASER_GAME__, w = g.scene.getScene('WorldMapScene'), sp = window.__DQ_TILES__.overworldSpace;
    const map0 = w.currentMapId, t0 = performance.now(); let i = 0, stuck = 0, last = null, moved = 0;
    const here = () => [sp.toCanonical(w.hero.x) / 48, sp.toCanonical(w.hero.y) / 48];
    try {
      while (i < cells.length) {
        if (performance.now() - t0 > maxMs) return { ok: false, why: 'timeout', i, at: here(), moved };
        if (w.currentMapId !== map0 || !g.scene.isActive('WorldMapScene')) return { ok: true, why: 'map', map: w.currentMapId, i, moved };
        const [cx, cy] = here(), tx = cells[i][0] + 0.5, ty = cells[i][1] + 0.5, dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy);
        if (d < tol) { i++; continue; }
        window.__DQ_STICK__ = { x: dx / d, y: dy / d, m: 1 };
        await new Promise(r => requestAnimationFrame(r));
        const n = here();
        if (last) { const st = Math.hypot(n[0] - last[0], n[1] - last[1]); moved += st; stuck = st < 0.0005 ? stuck + 1 : 0; }
        last = n;
        if (stuck > 90) return { ok: false, why: 'stuck', i, at: n, moved };
      }
      return { ok: true, why: 'arrived', at: here(), moved };
    } finally { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }
  }, { cells, tol, maxMs });
}
// Minimal PNG decode (8-bit RGB/RGBA, non-interlaced: what Chromium screenshots are), so screens
// can be compared pixel for pixel without a dependency. Returns { w, h, bpp, data }.
function decodePng(buf) {
  const zlib = require('zlib'); let o = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (o < buf.length) { const len = buf.readUInt32BE(o), type = buf.toString('latin1', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; if (d[8] !== 8 || d[12] !== 0 || (ct !== 2 && ct !== 6)) throw new Error('png format'); }
    else if (type === 'IDAT') idat.push(d); o += 12 + len; }
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), st = w * bpp, out = Buffer.alloc(st * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)], r = y * (st + 1) + 1, q = y * st;
    for (let x = 0; x < st; x++) { const a = x >= bpp ? out[q + x - bpp] : 0, b = y ? out[q + x - st] : 0, c = (x >= bpp && y) ? out[q + x - st - bpp] : 0; let v = raw[r + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      out[q + x] = v & 255; } }
  return { w, h, bpp, data: out };
}
function pngDiff(a, b) { const A = decodePng(a), B = decodePng(b); if (A.w !== B.w || A.h !== B.h || A.bpp !== B.bpp) return -1; let n = 0;
  for (let i = 0; i < A.data.length; i += A.bpp) if (A.data[i] !== B.data[i] || A.data[i + 1] !== B.data[i + 1] || A.data[i + 2] !== B.data[i + 2]) n++; return n; }
const multi = page => page.evaluate(() => (window.__QOK_MULTIACT__ ? window.__QOK_MULTIACT__.status() : null));
// Selectors to tap to answer the live battle quiz with choice idx. Since 2026-11-24 the quiz is a
// number keypad (digits, ± for a negative, then Enter = Attack/Defend); localStorage qok-keypad=0
// brings back the four [data-act="quizAns"] buttons. Usage: for (const s of await quizTaps(page, i)) await tap(s);
const QUIZ_UP = '#qok-ui .kpad, [data-act="quizAns"]';
const quizTaps = (page, idx) => page.evaluate(i => {
  i = Math.max(0, i);
  if (!document.querySelector('#qok-ui .kpad')) return [`[data-act="quizAns"][data-i="${i}"]`];
  const b = window.__PHASER_GAME__.scene.getScene('BattleScene'), a = ((b && b.quizQuestion && b.quizQuestion.answers) || [])[i];
  const v = String((a && a.text && a.text.en) || '0'), out = [];
  // pick-one questions (2026-12-09) show their two numbers as buttons: tap the one asked for, or the other one for a wrong answer
  const pk = [...document.querySelectorAll('#qok-ui [data-act="kpKey"][data-k^="pick"]')].map(e => e.getAttribute('data-k').slice(4));
  if (pk.length) return [`[data-act="kpKey"][data-k="pick${pk.includes(v) ? v : pk[0] === v ? pk[1] : pk.find(x => x !== String(((b.quizQuestion.answers || []).find(z => z.isCorrect) || {}).text.en)) || pk[0]}"]`];
  for (const c of v.replace('-', '')) out.push(`[data-act="kpKey"][data-k="${c}"]`);
  if (v.startsWith('-')) out.push('[data-act="kpKey"][data-k="pm"]');
  out.push('[data-act="kpKey"][data-k="go"]');
  return out;
}, idx);
module.exports = { chromium, URL_, OUT, save, allFlags, BOSSES, launch, toTitle, bootSave, noEncounters, pos, shot, stick, walkCells, multi, decodePng, pngDiff, QUIZ_UP, quizTaps };
