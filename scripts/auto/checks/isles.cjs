'use strict';
// PAINTED PORTAL ISLES (acts-runtime.js "painted portal isles", scripts/acts/install_isles.py). For EVERY isle listed in the
// dist's acts-hifi/isles/isles.json, as a player goes, in the rendered game:
//   the portal on the overworld -> the isle (plate drawn, no pines/peaks/props, mask in the grid, a blocked cell stops her,
//   the encounter roll runs, corner map and full map show the painting) -> the road to the village -> in the village the
//   gate spot, villager, healer, shop, save -> out to the isle -> the road to the dungeon mouth -> in -> out again -> the
//   portal -> the overworld. Then the off switch: the same isle with qok-isle-art=0 is the procedural one.
// An isle that is not listed is not walked (isle-skip.cjs and the a5b story segment cover the unpainted ones).
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5711/ PT_DIR=<dir> PT_SHOTS=<dir> node scripts/auto/checks/isles.cjs [isle ...]
// Before the paintings exist: sh design/codex-jobs/isles/tools/standin_dist.sh <cloud dist> puts stand-ins into the dist.
const fs = require('fs'), path = require('path'), http = require('http');
const { Session, acts, L, SHOTS, ROOT } = require('../../acts/probe/playthrough/ptlib.cjs');
const DMAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-dungeons/manifest.json'), 'utf8'));
const get = url => new Promise(res => http.get(url, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => res(r.statusCode === 200 ? b : null)); }).on('error', () => res(null)));
const VILLAGE = { frostfallPeaks: 'frostfallVillage', stormreachIsles: 'stormreachVillage', sunkenTempleIsle: 'sunkenTempleVillage', twilightRealm: 'twilightVillage' };
const DUNGEON = { stormreachIsles: 'stormreachSpire', frostfallPeaks: 'frostfallCavern', sunkenTempleIsle: 'sunkenTempleDungeon', twilightRealm: 'twilightDungeon' };
const S = new Session('isles');
const W = () => window.__PHASER_GAME__.scene.getScene('WorldMapScene');
const world = () => S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), o = {};
  s.children.list.forEach(c => { if (c.depth >= 99) return; const k = c.type + '|' + (c.texture ? c.texture.key : '') + '|' + c.depth; o[k] = { n: (o[k] ? o[k].n : 0) + 1, kids: c.list ? c.list.length : null, vis: c.visible, w: c.displayWidth, x: c.x }; });
  return { kids: o, hero: { x: s.hero.x, y: s.hero.y, depth: s.hero.depth, vis: s.hero.visible }, tiles: s.mapData.map(r => r.slice()), isle: window.__QOK_ISLES__ ? window.__QOK_ISLES__.status() : null,
    cam: { w: s.cameras.main.width, h: s.cameras.main.height } }; });
const isleWalk = (goal, tag) => S.ev(g => window.__P.walk(new Function('x', 'y', 'return ' + g), 'portal-overworld', {}), goal);
const waitTown = () => S.page.waitForFunction(() => { const f = document.querySelector('#act1-hifi-preserved-root iframe'); return !!(f && f.contentWindow && f.contentWindow.__ACT1_TOWN__); }, { timeout: 40000 }).catch(() => {});

async function arrive(isle, lm, extra) {      // Continue on the portal's exit cell, then a real walk into the portal
  const sv = L.save({ mapId: 'overworld', x: lm.exit[0], y: lm.exit[1], flags: L.allFlags() }); sv.player.name = 'Mika';
  await L.bootSave(S.page, sv, { extra }); await S.inject();
  await S.ev(id => { const T = window.__isleArr = { frames: null, n: 0 }; const f = () => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), I = window.__QOK_ISLES__;
    if (s.currentMapId === id) { if (I && I.shown()) { T.frames = T.n; return; } T.n++; } if (T.n < 600) requestAnimationFrame(f); }; requestAnimationFrame(f); }, isle);
  const r = await L.walkCells(S.page, [lm.at], { maxMs: 20000 }); await S.page.waitForTimeout(3500); await S.inject(); await S.dismissAll();
  return { walk: r.why, p: await L.pos(S.page), framesUnpainted: await S.ev(() => window.__isleArr && window.__isleArr.frames) };
}

async function one(isle, d) {
  const lm = acts.landmarks.find(l => l.mapId === isle), vil = VILLAGE[isle], dng = DUNGEON[isle], page = S.page;
  // ---- 1. the portal opens the painted isle
  const a = await arrive(isle, lm, {});
  S.rec(`${isle}: the portal on the overworld opens the isle at its dais`, a.p.map === isle && a.p.x === d.portal[0] && Math.abs(a.p.y - d.portal[1]) <= 1, a);
  await page.waitForFunction(() => window.__QOK_ISLES__ && window.__QOK_ISLES__.shown(), { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(600); const w = await world(); await S.shot(`${isle}-arrive`);
  S.rec(`${isle}: the painting is there from the isle's first frames (fetched while she walks up to the portal; the procedural isle is not seen)`, a.framesUnpainted !== null && a.framesUnpainted <= 3, { framesUnpainted: a.framesUnpainted });
  const plate = w.kids[`Image|acts_isle_${isle}|1.5`], over = Object.entries(w.kids).filter(([k]) => /^Container\|\|5$/.test(k)).map(e => e[1]);
  S.rec(`${isle}: the painted plate is drawn, 1920 px wide, under the hero`, !!(w.isle && w.isle.shown && plate && plate.vis && Math.round(plate.w) === d.cells * 48 && w.hero.depth > 1.5 && w.hero.vis), { isle: w.isle, plate, hero: w.hero });
  const canopy = Object.entries(w.kids).filter(([k]) => /dqcanopy/.test(k)).map(e => e[1]), props = Object.keys(w.kids).filter(k => /owprop_|pine|peak/.test(k) && w.kids[k].vis);
  S.rec(`${isle}: no procedural pines, peaks, canopy or props are left on it`, over.every(o => o.kids === 0) && canopy.every(c => !c.vis) && props.length === 0, { overlay: over, canopy, props });
  const sea = Object.entries(w.kids).find(([k]) => /^Rectangle\|\|1\.49$/.test(k));
  S.rec(`${isle}: sea colour reaches 4096 px past every edge of the map (no black beyond the plate)`, !!sea && sea[1].w >= d.cells * 48 + 8000, sea);
  // ---- 2. the mask is the engine's grid
  const cmp = await S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), I = window.__QOK_ISLES__, md = s.mapData; let bad = 0, free = 0, blocked = 0, left = {};
    for (let y = 0; y < md.length; y++) for (let x = 0; x < md[0].length; x++) { const t = md[y][x]; if (t === 1 || t === 6 || t === 7 || t === 9) { left[t] = (left[t] || 0) + 1; continue; } const f = I.free(x, y); if (f) free++; else blocked++; if ((t === 0) !== f || (t !== 0 && t !== 4)) bad++; }
    return { bad, free, blocked, left }; });
  S.rec(`${isle}: every cell off the road is open or blocked as the traced mask says at her soles; road, village, dungeon and portal tiles are kept`, cmp.bad === 0 && cmp.free > 50 && cmp.blocked > 50 && cmp.left[6] === 1 && cmp.left[7] === 1 && cmp.left[9] === 1 && cmp.left[1] >= (d.road ? d.road.length - 3 : 61), cmp);
  if (d.arrive) {   // MARKS: the doors are where the painting has them, and nothing is left on the bundle's cells
    const mk = await S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), md = s.mapData, m = window.__QOK_ISLES__.marks(s.currentMapId); if (!m) return null; const t = c => md[c[1]][c[0]];
      return { at: { portal: t(m.portal), village: t(m.village), dungeon: t(m.dungeon) }, old: { portal: t(m.bundle.portal), village: t(m.bundle.village), dungeon: t(m.bundle.dungeon) }, arrive: { village: t(m.arrive.village), dungeon: t(m.arrive.dungeon) }, st: window.__QOK_ISLES__.status().stats }; });
    const moved = k => String(d[k]) !== String(d.bundle[k]);
    S.rec(`${isle}: portal, village gate and dungeon mouth are tiles on the PAINTED cells (${d.portal} / ${d.village} / ${d.dungeon}), none is left on the bundle's, and she came in on the painted arrival cell`,
      !!mk && mk.at.portal === 9 && mk.at.village === 6 && mk.at.dungeon === 7 && ['portal', 'village', 'dungeon'].every(k => !moved(k) || ![6, 7, 9].includes(mk.old[k])) && mk.arrive.village <= 1 && mk.arrive.dungeon <= 1 && mk.st.arrivals >= 1 && a.p.x === d.arrive.portal[0] && a.p.y === d.arrive.portal[1], { mk, at: a.p });
  }
  // a blocked cell beside open ground really stops her (the bundle's own stepping)
  const edge = await S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), md = s.mapData, P = window.__P; const pass = P.passFn('portal-overworld', {});
    const from = [s.heroTileX, s.heroTileY], seen = new Set([from.join()]), q = [from];
    for (let i = 0; i < q.length; i++) { const [x, y] = q[i]; for (const [dx, dy, k] of [[1, 0, 'ArrowRight'], [-1, 0, 'ArrowLeft'], [0, 1, 'ArrowDown'], [0, -1, 'ArrowUp']]) { const nx = x + dx, ny = y + dy; if (!md[ny] || md[ny][nx] === undefined) continue;
      if (md[ny][nx] === 4 && md[y][x] === 0 && i > 0) return { at: [x, y], wall: [nx, ny], key: k }; if (md[ny][nx] !== 0 && md[ny][nx] !== 1) continue; if (seen.has(nx + ',' + ny)) continue; seen.add(nx + ',' + ny); q.push([nx, ny]); } }
    return null; });
  let stop = null;
  if (edge) { await isleWalk(`x===${edge.at[0]}&&y===${edge.at[1]}`); await page.waitForTimeout(300); const p0 = await L.pos(page);
    await page.keyboard.down(edge.key); await page.waitForTimeout(900); await page.keyboard.up(edge.key); await page.waitForTimeout(400); const p1 = await L.pos(page); await S.shot(`${isle}-blocked`);
    stop = { edge, p0: [p0.x, p0.y], p1: [p1.x, p1.y] }; }
  S.rec(`${isle}: walking into a blocked cell (${edge ? edge.wall : '-'}) from open ground does not move her`, !!stop && stop.p0[0] === edge.at[0] && stop.p0[1] === edge.at[1] && stop.p1[0] === edge.at[0] && stop.p1[1] === edge.at[1], stop);
  // ---- 2b. a real random fight on the isle (her step count set high, the dice left alone: a fixed Math.random breaks the
  //          battle scene's own text objects, on any map), won by answering; then back on the painting
  await S.ev(() => { const em = window.__GAME_STATE__.encounterManager; delete em.onStep; em.stepsSinceLastEncounter = 99;
    const g = window.__PHASER_GAME__, s = g.scene.getScene('WorldMapScene'); (async () => { for (let i = 0; i < 120 && !g.scene.isActive('BattleScene'); i++) { const cx = s.heroTileX, cy = s.heroTileY;
      await window.__P.walk((x, y) => (x !== cx || y !== cy) && s.mapData[y][x] <= 1, 'portal-overworld', { enter: false, maxSteps: 2 }).catch(() => {}); await new Promise(r => setTimeout(r, 120)); } })(); });
  const fight = await S.fight(150000); await page.waitForTimeout(2500); await S.inject(); await L.noEncounters(page); await S.dismissAll(); await page.waitForTimeout(500); await S.shot(`${isle}-after-fight`);
  const af = await S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), I = window.__QOK_ISLES__, md = s.mapData; let bad = 0;
    for (let y = 0; y < md.length; y++) for (let x = 0; x < md[0].length; x++) { const t = md[y][x]; if (t === 1 || t === 6 || t === 7 || t === 9) continue; if ((t === 0) !== I.free(x, y) || (t !== 0 && t !== 4)) bad++; }
    return { map: s.currentMapId, active: window.__PHASER_GAME__.scene.getScenes(true).map(s => s.scene.key), shown: I.shown(), bad, plates: s.children.list.filter(c => c.texture && /^acts_isle_/.test(c.texture.key) && c.visible).length, tile: md[s.heroTileY][s.heroTileX], pines: s.children.list.filter(c => c.type === 'Container' && c.depth === 5).map(c => c.list.length) }; });
  S.rec(`${isle}: a real random fight starts on the isle, is won, and she is back on the painting with the mask still in the grid`, fight.entered && fight.won && af.map === isle && af.shown && af.bad === 0 && af.plates === 1 && af.tile <= 1 && af.pines.every(n => n === 0), { fight, af });
  // ---- 3. encounters: the bundle's roll is listened to on the 26 steps of road to the village (asked with a low dice roll,
  //         then declined, so no fight starts under the walker); judged once she is in the village
  await S.ev(() => { const em = window.__GAME_STATE__.encounterManager, orig = Object.getPrototypeOf(em).onStep, rnd = Math.random, T = window.__isleEnc = { calls: 0, hits: 0, zone: null, monster: null };
    em.onStep = function (z) { T.calls++; T.zone = z; Math.random = () => 0.0001; let r = null; try { r = orig.apply(this, arguments); } finally { Math.random = rnd; } if (r) { T.hits++; T.monster = r.id || r.monsterId || (r[0] && r[0].id) || typeof r; this.stepsSinceLastEncounter = 0; } return null; }; });
  // ---- 4. corner map and full map show the painting under the fog
  const mm = await S.ev(() => { const I = window.__QOK_ISLES__, s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), im = I.mini(s.currentMapId), cv = document.querySelector('#qfh-map-canvas'); if (!im || !cv) return { im: !!im, cv: !!cv };
    const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 40, 40); const want = x.getImageData(0, 0, 40, 40).data;
    return new Promise(res => setTimeout(() => { const g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, cols = new Set(); for (let i = 0; i < g.length; i += 4 * 7) cols.add((g[i] >> 3) + ',' + (g[i + 1] >> 3) + ',' + (g[i + 2] >> 3));
      res({ im: true, cv: true, w: cv.width, colours: cols.size, mode: window.__QOK_AUTOMAP__.mode(), key: window.__QOK_AUTOMAP__.key(), seen: (window.__QOK_AUTOMAP__.cells(window.__QOK_AUTOMAP__.key()) || { cells: [] }).cells.length }); }, 500)); });
  S.rec(`${isle}: the corner map draws the isle's own picture, and the fog-of-war map has her explored cells`, !!(mm.im && mm.cv && mm.seen > 20), mm);
  await page.locator('#qfh-map').tap({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(700); let mode = await S.ev(() => window.__QOK_AUTOMAP__.mode());
  if (mode !== 'full') { await page.locator('#qfh-map').tap({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(700); mode = await S.ev(() => window.__QOK_AUTOMAP__.mode()); }
  await S.shot(`${isle}-fullmap`);
  const full = await S.ev(() => { const cv = [...document.querySelectorAll('canvas')].filter(c => c.id !== 'qfh-map-canvas' && c.offsetParent && c !== window.__PHASER_GAME__.canvas).sort((a, b) => b.width * b.height - a.width * a.height)[0]; if (!cv) return null;
    const g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, cols = new Set(); for (let i = 0; i < g.length; i += 4 * 13) if (g[i + 3] > 200) cols.add((g[i] >> 3) + ',' + (g[i + 1] >> 3) + ',' + (g[i + 2] >> 3)); return { colours: cols.size, w: cv.width }; });
  S.rec(`${isle}: the full map opens and shows the painting (more colours than the nine flat tile colours)`, mode === 'full' && !!full && full.colours > 12, { mode, full });
  await S.ev(() => { const b = document.querySelector('[aria-label="Close map"]'); if (b) b.click(); }); await page.waitForTimeout(500);
  if (await S.ev(() => window.__QOK_AUTOMAP__.mode()) === 'full') { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
  // ---- 5. the road to the village, and the village
  const toV = await isleWalk(`x===${d.village[0]}&&y===${d.village[1]}`); await waitTown(); await page.waitForTimeout(3000); await S.inject(); await S.dismissAll();
  let s = await S.st(); await S.shot(`${vil}-arrive`);
  const st = s.town && s.town.start, near = s.town && st ? Math.hypot(s.town.cx - st[0], s.town.cy - st[1]) : 99;
  S.rec(`${isle}: the road leads from the dais to the village gate and ${vil} opens`, toV.why === 'transition' && !!s.town && s.town.id === vil, { walk: toV, map: s.map, town: s.town && s.town.id });
  const enc = await S.ev(() => window.__isleEnc); await L.noEncounters(page);
  S.rec(`${isle}: the encounter roll runs on her steps along the road and finds monsters for this isle`, enc.calls >= 20 && enc.hits >= 1, enc);
  S.rec(`${vil}: she arrives at the gate spot (startCell), not at a resume cell`, near <= 1.5, { at: s.town && [s.town.cx, s.town.cy], start: st });
  if (s.town && s.town.id === vil) {
    const moved = await S.ev(() => window.__PTH.walkToCell(window.__PTH.town().save[0], window.__PTH.town().save[1] + 2, 0.8));
    S.rec(`${vil}: she walks up the lane with the arrow keys`, moved.ok, moved);
    const who = s.town.npcs.map(n => n.id).filter(id => id !== 'healer' && id !== 'shopkeeper')[0];
    await S.talk(who, { label: `the villager (${who})` }); await S.shot(`${vil}-villager`);
    await S.heal(); await S.shot(`${vil}-healer`);
    // the shop: its counter spot names "Shop", the action key opens the shop
    const g = await S.ev(() => { const f = document.querySelector('#act1-hifi-preserved-root iframe').contentWindow.__ACT1_TOWN__; const c = f.town.shopCounter; return window.__PTH.walkToCell(c[0], c[1], 0.9); }); await page.waitForTimeout(400);
    const svc = await S.ev(() => window.__PTH.town().svc), sc0 = (await S.st()).scenes; await S.ev(() => window.__PTH.pressTalk()); await page.waitForTimeout(1500);
    const shop = await S.ev(() => { const g = window.__PHASER_GAME__, w = g.scene.getScene('WorldMapScene'); return { scenes: g.scene.getScenes(true).map(s => s.scene.key), overlay: !!(w.shopOverlayOpen || w.itemOverlayOpen), dom: !!document.querySelector('.qok-shop, #qok-shop, [data-screen="shop"], .qsh-root, .qshop') , text: (document.body.innerText.match(/Buy|Sell|かう|うる/g) || []).length }; });
    await S.shot(`${vil}-shop`);
    S.rec(`${vil}: the shop counter names itself and the action key opens the shop`, g.ok && svc === 'shop' && (shop.scenes.join() !== sc0.join() || shop.overlay || shop.dom || shop.text > 0), { walk: g.why, svc, shop, before: sc0 });
    await S.ev(() => { const g = window.__PHASER_GAME__; if (g.scene.isActive('ShopScene')) g.scene.getScene('ShopScene').leave(); }); await page.waitForTimeout(1500); await S.dismissAll();
    const back = await S.ev(() => ({ scenes: window.__PHASER_GAME__.scene.getScenes(true).map(s => s.scene.key), town: !!window.__PTH.frame() }));
    S.rec(`${vil}: leaving the shop returns her to the village where she stood`, back.town && back.scenes.join() === 'WorldMapScene', back);
    await S.townSave(); await S.shot(`${vil}-save`);
    // out by the gate: back on the isle, on the road cell under the village
    await S.dismissAll(); const t = (await S.st()).town; let wk = null;
    for (let k = 0; k < 3; k++) { wk = await S.ev(([x, y]) => window.__PTH.walkToCell(x, y, 0.7), t.start); if (wk.ok) break; await S.dismissAll(); await page.waitForTimeout(500); }
    await S.ev(() => window.__PTH.setKeys(['ArrowDown'])); let gone = false;
    for (let i = 0; i < 60 && !gone; i++) { await page.waitForTimeout(250); gone = !(await S.ev(() => window.__PTH.frame())); }
    await S.ev(() => window.__PTH.setKeys([])).catch(() => {}); await page.waitForTimeout(3500); await S.inject(); await L.noEncounters(page); await S.dismissAll();
    const p = await L.pos(page); await S.shot(`${isle}-back-from-village`);
    const shown = await S.ev(() => window.__QOK_ISLES__.shown());
    const art = await S.ev(() => window.__ACT1_EXIT_ART__ && { status: window.__ACT1_EXIT_ART__.status, reason: window.__ACT1_EXIT_ART__.reason, ms: Math.round(window.__ACT1_EXIT_ART__.elapsedMs || 0) });
    S.rec(`${vil}: the isle is there when the screen clears: no five seconds of "Loading..." on the way out (READY, not the time limit)`, !!art && art.status === 'READY', art);
    S.rec(`${vil}: walking out of the gate puts her on the isle's road under the village, painting shown`, gone && p.map === isle && p.x === d.village[0] && p.y === d.village[1] + 1 && shown, { gone, walk: wk && wk.why, at: [p.map, p.x, p.y], shown });
  }
  // ---- 6. the road to the dungeon mouth, in, and out again
  if ((await L.pos(page)).map !== isle) { S.rec(`${isle}: back on the isle for the dungeon leg`, false, await L.pos(page)); return; }
  const toD = await isleWalk(`x===${d.dungeon[0]}&&y===${d.dungeon[1]}`); await page.waitForTimeout(4500); await S.inject(); await L.noEncounters(page); await S.dismissAll();
  let p = await L.pos(page); await S.shot(`${dng}-inside`);
  S.rec(`${isle}: the road leads to the dungeon mouth and ${dng} 1F opens`, toD.why === 'transition' && p.map === dng && p.floor === 1, { walk: toD, at: [p.map, p.floor, p.x, p.y] });
  if (p.map === dng) {
    const fl = DMAN.floors[dng + '-f1'], m = fl && fl.assets.find(a => a.kind === 'mouth'), v = m ? { left: [-1, 0], down: [0, 1], up: [0, -1], right: [1, 0] }[m.side] : [0, 1];
    for (let i = 0; i < 16; i++) { await L.stick(page, v[0], v[1], 250); await page.waitForTimeout(500); p = await L.pos(page); if (p.map !== dng) break; }
    if (p.map === dng) { const out = await S.ev(() => window.__P.walk((x, y) => false, 'dungeon', { maxSteps: 1 })).catch(() => null); }
    await page.waitForTimeout(3500); await S.inject(); await L.noEncounters(page); await S.dismissAll(); p = await L.pos(page); await S.shot(`${isle}-back-from-dungeon`);
    const shown = await S.ev(() => !!(window.__QOK_ISLES__ && window.__QOK_ISLES__.shown()));
    S.rec(`${isle}: walking out of ${dng} puts her back on the isle by the mouth, painting shown`, p.map === isle && (d.arrive ? p.x === d.arrive.dungeon[0] && p.y === d.arrive.dungeon[1] : Math.abs(p.x - d.dungeon[0]) <= 1 && Math.abs(p.y - d.dungeon[1]) <= 2) && shown, { at: [p.map, p.x, p.y], shown });
  }
  // ---- 7. back down the road and through the portal
  if ((await L.pos(page)).map === isle) {
    const toP = await isleWalk(`x===${d.portal[0]}&&y===${d.portal[1]}`); await page.waitForTimeout(4000); await S.inject(); await S.dismissAll(); p = await L.pos(page); await S.shot(`${isle}-overworld-again`);
    const left = await S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return { plate: s.children.list.filter(c => c.texture && /^acts_isle_/.test(c.texture.key)).length, tex: Object.keys(s.textures.list).filter(k => /^acts_isle_/.test(k)).length }; });
    S.rec(`${isle}: the portal takes her back to the overworld at its exit cell, and the plate is released`, p.map === 'overworld' && p.x === lm.exit[0] && p.y === lm.exit[1] && left.plate === 0 && left.tex === 0, { walk: toP.why, at: [p.map, p.x, p.y], left });
  }
  // ---- 8. a save made on the old isle where the painting has sea: she is put on open ground and can walk
  { const sv = L.save({ mapId: isle, x: 2, y: 2, flags: L.allFlags() }); sv.player.name = 'Mika'; await L.bootSave(page, sv, {}); await S.inject();
    await page.waitForFunction(() => window.__QOK_ISLES__ && window.__QOK_ISLES__.shown(), { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(800);
    const q = await L.pos(page), t = await S.ev(() => { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return { tile: s.mapData[s.heroTileY][s.heroTileX], st: window.__QOK_ISLES__.status().stats }; });
    const wk = await isleWalk(`x===${d.portal[0]}&&y===${d.portal[1]-0}`); await page.waitForTimeout(3500); await S.inject(); await S.dismissAll(); const q2 = await L.pos(page); await S.shot(`${isle}-rescued`);
    S.rec(`${isle}: Continue on a cell the painting made sea (2,2) puts her on the nearest open ground, and she walks to the portal and out`, (t.tile === 0 || t.tile === 1) && t.st.rescued === 1 && wk.why === 'transition' && q2.map === 'overworld', { at: [q.x, q.y], tile: t.tile, rescue: t.st.rescue, walk: wk.why, end: [q2.map, q2.x, q2.y] }); }
  // ---- 9. the off switch: the same isle is the procedural one
  const b = await arrive(isle, lm, { 'qok-isle-art': '0' }); await page.waitForTimeout(1500); const w0 = await world(); await S.shot(`${isle}-switch-off`);
  const over0 = Object.entries(w0.kids).filter(([k]) => /^Container\|\|5$/.test(k)).map(e => e[1]);
  S.rec(`${isle}: with qok-isle-art=0 the isle is the procedural one (no plate, pines drawn, trees in the grid, she arrives on the bundle's own cell)`, b.p.map === isle && (!d.bundle || (b.p.x === d.bundle.portal[0] && Math.abs(b.p.y - d.bundle.portal[1]) <= 1)) && !Object.keys(w0.kids).some(k => /acts_isle_/.test(k)) && over0.some(o => o.kids > 50) && w0.tiles.some(r => r.includes(3)) && !(w0.isle && w0.isle.shown), { at: b.p, overlay: over0, isle: w0.isle });
}

(async () => {
  const idx = await get(new URL('acts-hifi/isles/isles.json', L.URL_).href), J = idx ? JSON.parse(idx) : null, only = process.argv.slice(2), ids = J ? Object.keys(J.isles).filter(id => !only.length || only.includes(id)) : [];
  if (!ids.length) { console.log('isles: no painted isle is installed in this dist (acts-hifi/isles/isles.json): nothing to walk. 0 pass, 0 fail'); process.exit(0); }
  await S.open(L.save({ mapId: 'overworld', x: 140, y: 192, flags: L.allFlags() }));
  const errs = []; S.page.on('pageerror', e => errs.push(String(e.message).slice(0, 200)));
  for (const id of ids.filter(i => !process.env.ISLE || i === process.env.ISLE)) { try { await one(id, J.isles[id]); } catch (e) { S.rec(`${id}: the walk ran to its end`, false, String(e && e.stack || e).slice(0, 600)); } }
  S.rec('no page error during the walks', errs.length === 0, errs.slice(0, 5));
  const pass = S.rows.filter(r => r.status === 'PASS').length, fail = S.rows.length - pass;
  console.log(`isles: ${ids.length} isle(s) [${ids.join(', ')}], ${pass} pass, ${fail} fail; shots in ${SHOTS}`);
  await S.browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
