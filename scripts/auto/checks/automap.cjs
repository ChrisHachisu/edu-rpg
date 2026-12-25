'use strict';
// Self-filling map (fog of war) check (brief A1, owner-locked 2026-12-03). Code: public/ui-overhaul.js
// section "AUTOMAP", styles public/ui-overhaul.css "AUTOMAP full-screen map".
//   a  new game (a save without qokMap): overworld explored cells lie only near the hero; the corner
//      map is fog colour outside the reveal
//   b  walking (the analog stick, as the other field checks drive it) grows the explored set around
//      the path and nowhere else
//   c  icon -> corner -> full -> X -> icon by finger taps; while full, held arrow keys and a held
//      stick do not move her and a tap on the sheet reaches nothing under it; closing gives input back
//   d  manual save in a town, walk more, load that save: explored set = the saved one; auto save
//      likewise; the same save without qokMap loads dark
//   e  coastalReef (Act 1), banditHideout (trip wires + spikes) and scorchedRuins (cracked walls):
//      corner and full maps render; every revealed walkable cell is walkable in mapData; every
//      revealed cell is a lit floor cell or touches one, and lit floor joins up with her path (no
//      light through a wall); secrets stay hidden; floor buttons list only visited floors
//   f  off switch qok-automap=0: the corner map is drawn in full as before (with AM_BASE_URL set,
//      pixel-compared to that build), taps fold/unfold it, no full screen, no dungeon map, no qokMap
//   g  qokMap stays under 20 KB after a long walk
//   ja the full-screen title in kana and kanji
//   a  (also) inside the reveal the corner map is the same pixels as the off-switch map at the same spot (no haze)
//   pin  at Greenhollow's gate the town pin is drawn on the corner and the full map (her reticle covered it)
//   portal  a portal land's full map carries the land's own name (EN, kana, kanji)
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5603/ node scripts/auto/checks/automap.cjs [group ...]
// AM_SHOTS=<dir>: the owner's screenshots (390x844, DPR 1). AM_BASE_URL=<url of a build without the
// automap>: group f also pixel-compares the off-switch corner map with it.
const fs = require('fs'), path = require('path');
const U = require('./_uilib.cjs');
const GROUP = U.runGroups(__filename, ['a', 'b', 'c', 'd', 'e1', 'e2', 'e3', 'f', 'g', 'ja', 'pin', 'portal'], 'automap');
const F = require('./field-lib.cjs'), X = require('../explore/xlib.cjs');
const { L, rec } = U;
const SHOTS = process.env.AM_SHOTS || '';
const R_OW = 11, FOG = [11, 13, 18];
const A1 = JSON.parse(fs.readFileSync(path.join(F.ROOT, 'public/act1-dungeon-floors.json'), 'utf8')).floors;
const ptsrc = fs.readFileSync(path.join(F.ROOT, 'scripts/acts/probe/playthrough/ptlib.cjs'), 'utf8');
const HELP = ptsrc.slice(ptsrc.indexOf('const HELP = () => {') + 'const HELP = '.length, ptsrc.indexOf('\nclass Session'));

async function shotTo(page, name) {
  if (!SHOTS) return;
  try { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); console.log(`[INFO] screenshot ${path.join(SHOTS, name + '.png')}`); } catch (e) { console.log('[INFO] shot failed', name, e.message); }
}
const AM = page => page.evaluate(() => { const A = window.__QOK_AUTOMAP__, w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), k = A && A.key();
  return { off: A ? A.off() : null, mode: A && A.mode(), kind: A && A.kind(), key: k, map: w.currentMapId, floor: w.currentFloor || 1, hero: [w.heroTileX, w.heroTileY], hx: w.hero.x, hy: w.hero.y }; });
const cells = (page, key) => page.evaluate(k => { window.__QOK_AUTOMAP__.flush(); return window.__QOK_AUTOMAP__.cells(k); }, key);
const settleMap = page => page.waitForTimeout(700);
// record her cell every 40 ms (the reveal runs when it changes), read back with pathOf
const trackPath = page => page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); window.__amPath = []; clearInterval(window.__amPathT);
  window.__amPathT = setInterval(() => { const p = window.__amPath, c = [w.heroTileX, w.heroTileY, w.currentMapId + ':' + (w.currentFloor || 1)]; const l = p[p.length - 1]; if (!l || l[0] !== c[0] || l[1] !== c[1] || l[2] !== c[2]) p.push(c); }, 40); });
const pathOf = page => page.evaluate(() => (window.__amPath || []).slice());
const near = (a, b, r) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 <= r * r + r;
function circleCount(cx, cy, r, W, H) { let n = 0; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (x >= 0 && y >= 0 && x < W && y < H && near([x, y], [cx, cy], r)) n++; return n; }
async function bootOw(page, o = {}, extra = {}) {
  const s = L.save({ mapId: 'overworld', x: o.x || 69, y: o.y || 262, flags: { ...L.allFlags(), ...F.ALLB }, inventory: F.INV, completedQuests: F.QUESTS, locale: o.locale || 'en', kanjiMode: !!o.kanji });
  await L.bootSave(page, s, { extra });
  await settleMap(page);
  return s;
}
// the corner map canvas: its client rect, and cell (x,y) -> client px for an 80-cell overworld window
const cornerGeo = page => page.evaluate(() => { const c = document.getElementById('qfh-map-canvas'), r = c.getBoundingClientRect(), w = window.__PHASER_GAME__.scene.getScene('WorldMapScene');
  const W = w.mapData[0].length, H = w.mapData.length, span = 80, sx = Math.max(0, Math.min(Math.max(0, W - span), w.heroTileX - 40)), sy = Math.max(0, Math.min(Math.max(0, H - span), w.heroTileY - 40));
  return { l: r.left, t: r.top, w: r.width, h: r.height, sx, sy, span, W, H, hero: [w.heroTileX, w.heroTileY] }; });
const isFog = q => Math.abs(q[0] - FOG[0]) <= 3 && Math.abs(q[1] - FOG[1]) <= 3 && Math.abs(q[2] - FOG[2]) <= 3;

// ---------------------------------------------------------------- a, b
async function groupA(page) {
  await bootOw(page);
  const s = await AM(page);
  rec('a the overworld map is on (kind open, key overworld) and shows as the corner map', s.kind === 'open' && s.key === 'overworld' && s.mode === 'corner', s);
  const c = await cells(page, 'overworld');
  const far = c.cells.filter(i => !near([i % c.w, (i / c.w) | 0], s.hero, R_OW));
  const want = circleCount(s.hero[0], s.hero[1], R_OW, c.w, c.h);
  rec('a a save without qokMap starts dark: explored cells are exactly the 11-cell circle round her', far.length === 0 && c.cells.length === want, `${c.cells.length} explored (circle ${want}), ${far.length} outside it, hero ${s.hero}`);
  await page.waitForTimeout(400);
  const g = await cornerGeo(page), img = await F.grab(page), k = img.w / 390, sc = g.w / g.span;
  let fogN = 0, fogBad = [], litN = 0, n = 0;
  for (let cy = g.sy + 1; cy < g.sy + g.span - 1; cy += 2) for (let cx = g.sx + 1; cx < g.sx + g.span - 1; cx += 2) {
    const d2 = (cx - g.hero[0]) ** 2 + (cy - g.hero[1]) ** 2, q = F.px(img, (g.l + (cx - g.sx + .5) * sc) * k, (g.t + (cy - g.sy + .5) * sc) * k);
    if (d2 > (R_OW + 3) ** 2) { n++; if (isFog(q)) fogN++; else if (fogBad.length < 5) fogBad.push([cx, cy, q]); }
    else if (d2 < (R_OW - 3) ** 2 && !isFog(q)) litN++;
  }
  rec('a corner map: every sampled pixel outside the reveal is fog colour', n > 100 && fogN === n, `${fogN}/${n} fog ${JSON.stringify(fogBad)}`);
  rec('a corner map: inside the reveal the relief shows (not fog)', litN > 20, `${litN} lit samples`);
  await shotTo(page, 'overworld-corner-fogged');
  // no haze: the explored middle of the corner map equals the off-switch render at the same spot
  const grabIn = () => page.evaluate(R => { const c = document.getElementById('qfh-map-canvas'), w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const W = w.mapData[0].length, H = w.mapData.length, sx = Math.max(0, Math.min(W - 80, w.heroTileX - 40)), sy = Math.max(0, Math.min(H - 80, w.heroTileY - 40)), sc = c.width / 80, out = [];
    for (let py = 0; py < c.height; py++) for (let px = 0; px < c.width; px++) { const cx = px / sc + sx, cy = py / sc + sy, dd = Math.hypot(cx - w.heroTileX - .5, cy - w.heroTileY - .5);
      if (dd < R && dd > 7 / sc) { const i = (py * c.width + px) * 4; out.push(d[i], d[i + 1], d[i + 2]); } } return out; }, R_OW - 2);
  await page.waitForTimeout(300);
  const on = await grabIn();
  await bootOw(page, {}, { 'qok-automap': '0' }); await page.waitForTimeout(700);
  const off = await grabIn();
  let maxd = 0, sum = 0; for (let i = 0; i < Math.min(on.length, off.length); i++) { const dd = Math.abs(on[i] - off[i]); maxd = Math.max(maxd, dd); sum += on[i] - off[i]; }
  rec('a no haze: inside the reveal the corner map matches the off-switch render pixel for pixel', on.length > 1500 && on.length === off.length && maxd <= 2, `${on.length / 3} px compared, max channel diff ${maxd}, mean ${(sum / (on.length || 1)).toFixed(2)}`);
}
async function groupB(page) {
  await bootOw(page);
  const s0 = await AM(page), c0 = await cells(page, 'overworld');
  await trackPath(page);
  const w1 = await L.walkCells(page, [[s0.hero[0] + 14, s0.hero[1]], [s0.hero[0] + 14, s0.hero[1] + 10], [s0.hero[0] + 4, s0.hero[1] + 10]], { maxMs: 30000 });
  await page.waitForTimeout(500);
  const p = await pathOf(page), c1 = await cells(page, 'overworld'), s1 = await AM(page);
  const pts = p.filter(q => q[2] === 'overworld:1').map(q => [q[0], q[1]]);
  const moved = pts.reduce((m, q) => Math.max(m, Math.abs(q[0] - s0.hero[0]) + Math.abs(q[1] - s0.hero[1])), 0);
  rec('b she walked (stick)', moved >= 8, `walk ${w1.why}, ${pts.length} cells on the path, ${moved} cells out, now ${s1.hero}`);
  rec('b the explored set grew', c1.cells.length > c0.cells.length + 150, `${c0.cells.length} -> ${c1.cells.length}`);
  const stray = c1.cells.filter(i => { const x = i % c1.w, y = (i / c1.w) | 0; return !pts.some(q => near([x, y], q, R_OW)) && !near([x, y], s0.hero, R_OW); });
  rec('b every explored cell lies within 11 cells of a cell she stood on', stray.length === 0, `${stray.length} strays ${JSON.stringify(stray.slice(0, 5).map(i => [i % c1.w, (i / c1.w) | 0]))}`);
  const set = new Set(c1.cells), miss = [];
  for (const q of pts) for (let y = q[1] - R_OW; y <= q[1] + R_OW; y++) for (let x = q[0] - R_OW; x <= q[0] + R_OW; x++)
    if (x >= 0 && y >= 0 && x < c1.w && y < c1.h && near([x, y], q, R_OW - 1) && !set.has(y * c1.w + x)) miss.push([x, y]);
  rec('b ...and around every cell of her path the circle is explored', miss.length === 0, `${miss.length} cells missing ${JSON.stringify(miss.slice(0, 5))}`);
}
// ---------------------------------------------------------------- c
async function groupC(page) {
  await bootOw(page);
  const mode = () => page.evaluate(() => window.__QOK_AUTOMAP__.mode());
  const vis = () => page.evaluate(() => { const e = document.getElementById('qok-amfull'); return !!(e && !e.hidden && e.getBoundingClientRect().width > 300); });
  const m0 = await mode();
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
  const m1 = await mode(), v1 = await vis();
  rec('c corner -> tap -> full screen map', m0 === 'corner' && m1 === 'full' && v1, `${m0} -> ${m1}, sheet shown ${v1}`);
  const t = await page.evaluate(() => document.getElementById('qok-amfull-title').textContent);
  rec('c full screen title reads "World map"', t === 'World map', t);
  await shotTo(page, 'overworld-full');
  // input is shut: held arrow key, held stick, a tap on the sheet
  const p0 = await AM(page);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1300); await page.keyboard.up('ArrowRight');
  await page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: 1, m: 1 }; }); await page.waitForTimeout(1300); await page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; });
  await page.touchscreen.tap(195, 470); await page.waitForTimeout(300);
  await page.touchscreen.tap(40, 820); await page.waitForTimeout(600);   // where the Status tab sits under the sheet
  const p1 = await AM(page), menu = await U.active(page, 'MenuScene'), m2 = await mode();
  rec('c while full: a held arrow key and a held stick do not move her', Math.abs(p1.hx - p0.hx) < 1 && Math.abs(p1.hy - p0.hy) < 1, `hero px ${Math.round(p0.hx)},${Math.round(p0.hy)} -> ${Math.round(p1.hx)},${Math.round(p1.hy)}`);
  rec('c while full: taps on the sheet (map area, the Status tab beneath) reach nothing under it', !menu && m2 === 'full', `menu ${menu}, mode ${m2}`);
  await page.locator('#qok-amfull-x').tap(); await page.waitForTimeout(500);
  const m3 = await mode(), v3 = await vis(), col = await page.evaluate(() => window.__PHASER_GAME__.scene.getScene('WorldMapScene').minimapCollapsed);
  const icon = await page.evaluate(() => { const e = document.getElementById('qfh-map'); return e.classList.contains('collapsed') && getComputedStyle(document.getElementById('qfh-map-icon')).display !== 'none'; });
  rec('c X -> icon (the folded map, wm.minimapCollapsed)', m3 === 'icon' && !v3 && col === true && icon, `${m3}, sheet ${v3}, collapsed ${col}, icon ${icon}`);
  const q0 = await AM(page);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.up('ArrowRight');
  await L.stick(page, 1, 0, 700); await page.waitForTimeout(300);
  const q1 = await AM(page);
  rec('c closed: movement works again', q1.hx - q0.hx > 20, `hero x ${Math.round(q0.hx)} -> ${Math.round(q1.hx)}`);
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
  const m4 = await mode();
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
  const m5 = await mode();
  rec('c icon -> tap -> corner -> tap -> full', m4 === 'corner' && m5 === 'full', `${m4}, ${m5}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  const m6 = await mode(), menu2 = await U.active(page, 'MenuScene');
  rec('c Escape closes the full map to its icon and opens no menu', m6 === 'icon' && !menu2, `${m6}, menu ${menu2}`);
}
// ---------------------------------------------------------------- d
async function groupD(page) {
  const sv = await bootOw(page, { x: 69, y: 258 });
  // explore a little, then walk into Greenhollow (door 69,255)
  await L.walkCells(page, [[75, 258], [75, 262], [69, 262], [69, 256]], { maxMs: 25000 });
  const w = await L.walkCells(page, [[69, 255]], { maxMs: 25000 });
  await page.waitForFunction(() => { const f = document.querySelector('#act1-hifi-preserved-root iframe'); return !!(f && f.contentWindow && f.contentWindow.__ACT1_TOWN__); }, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const inTown = await page.evaluate(() => window.__QOK_SAVES__.inTown());
  // the menu's Save in a town is __QOK_SAVES__.manualSave() (it calls the bundle's saveGame)
  const saved = await page.evaluate(() => window.__QOK_SAVES__.manualSave());
  const sSave = await cells(page, 'overworld');
  const recM = await page.evaluate(() => JSON.parse(localStorage.getItem('edu-rpg-save')));
  rec('d manual save in a town writes qokMap into the save record', inTown && saved && !!(recM && recM.player.qokMap && recM.player.qokMap.m.overworld), `walk ${w.why}, in town ${inTown}, saved ${saved}, keys ${recM && recM.player.qokMap ? Object.keys(recM.player.qokMap.m) : 'none'}`);
  // walk out and on (more of the map), then an auto save, then more again
  await page.evaluate(`(${HELP.trim().replace(/;\s*$/, '')})()`);
  const ex = await page.evaluate(() => { const f = document.querySelector('#act1-hifi-preserved-root iframe'); return f.contentWindow.__ACT1_TOWN__.town.exit.cell; });
  await page.evaluate(([x, y]) => window.__PTH.walkToCell(x, y - 0.8, 0.6), ex);
  await page.evaluate(() => window.__PTH.setKeys(['ArrowDown'])); await page.waitForTimeout(2500); await page.evaluate(() => window.__PTH.setKeys([]));
  await page.waitForFunction(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return w && w.currentMapId === 'overworld' && !document.querySelector('#act1-hifi-preserved-root:not([hidden]) iframe'); }, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500); await L.noEncounters(page);
  await L.walkCells(page, [[69, 262], [90, 262]], { maxMs: 25000 });
  await page.evaluate(() => window.__QOK_SAVES__.autoSaveNow(true));   // the call the hide handler and the arrival watcher make
  const sAuto = await cells(page, 'overworld');
  const recA = await page.evaluate(() => JSON.parse(localStorage.getItem('edu-rpg-autosave')));
  await L.walkCells(page, [[90, 275], [80, 275]], { maxMs: 25000 });
  const sMore = await cells(page, 'overworld');
  rec('d she explored more after each save', sAuto.cells.length > sSave.cells.length && sMore.cells.length > sAuto.cells.length, `${sSave.cells.length} at the manual save, ${sAuto.cells.length} at the auto save, ${sMore.cells.length} now`);
  const same = (a, b) => a && b && a.w === b.w && a.cells.length === b.cells.length && a.cells.every((v, i) => v === b.cells[i]);
  // load each record through the title's Continue (a fresh page: nothing survives in memory)
  await L.bootSave(page, recM); await settleMap(page);
  const lM = await cells(page, 'overworld'), pm = await AM(page);
  rec('d loading the manual save: the explored set is the saved one', same(lM, sSave), `${lM && lM.cells.length} loaded vs ${sSave.cells.length} saved, at ${pm.map}`);
  await L.bootSave(page, recA); await settleMap(page);
  const lA = await cells(page, 'overworld'), pa = await AM(page);
  // the reload lands her where the auto save stood, so the circle there is lit again: compare the saved set as a subset plus nothing far away
  const setA = new Set(lA.cells), lost = sAuto.cells.filter(i => !setA.has(i)), extraA = lA.cells.filter(i => !sAuto.cells.includes(i) && !near([i % lA.w, (i / lA.w) | 0], pa.hero, R_OW));
  rec('d loading the auto save: the explored set is the saved one', lost.length === 0 && extraA.length === 0 && lA.cells.length < sMore.cells.length, `${lA.cells.length} loaded vs ${sAuto.cells.length} saved (${sMore.cells.length} before reload), lost ${lost.length}, extra ${extraA.length}`);
  const bare = JSON.parse(JSON.stringify(recA)); delete bare.player.qokMap;
  await L.bootSave(page, bare); await settleMap(page);
  const lB = await cells(page, 'overworld'), pb = await AM(page), wantB = circleCount(pb.hero[0], pb.hero[1], R_OW, lB.w, lB.h);
  rec('d the same save without qokMap loads dark (only the circle round her)', lB.cells.length === wantB, `${lB.cells.length} explored, circle ${wantB}`);
}
// ---------------------------------------------------------------- e
const BLOCK = new Set([1, 4, 5, 7, 14, 15, 18, 23, 28]);            // canMove()'s dungeon branch
const WALKC = new Set([1, 4, 5, 6]);                                // automap classes that can be walked on
async function checkFloor(page, o) {
  await page.waitForTimeout(1300);
  const path_ = await pathOf(page);
  const md = await page.evaluate(() => window.__PHASER_GAME__.scene.getScene('WorldMapScene').mapData.map(r => r.slice()));
  const cur = await AM(page);
  // corner render: the parchment colours are on the canvas
  const cr = await page.evaluate(() => { const c = document.getElementById('qfh-map-canvas'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let fl = 0, wa = 0;
    for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - 0xd9) < 4 && Math.abs(d[i + 1] - 0xc7) < 4 && Math.abs(d[i + 2] - 0x9c) < 4) fl++; else if (Math.abs(d[i] - 0x5a) < 4 && Math.abs(d[i + 1] - 0x46) < 4 && Math.abs(d[i + 2] - 0x30) < 4) wa++; } return { fl, wa }; });
  rec(`e ${cur.key}: the corner map draws the explored floor and walls`, cr.fl > 200 && cr.wa > 50, cr);
  if (o.shotCorner) await shotTo(page, o.shotCorner);
  // the live floor's explored cells against the grid
  const keys = [...new Set(path_.map(q => q[2]))];
  for (const key of keys) {
    if (key !== cur.key) continue;                                  // the floor on screen: the grid we hold is this one
    const c = await cells(page, key), W = c.w, H = c.h, set = new Map(c.cells.map((v, i) => [v, c.cls[i]]));
    const badWalk = [], badLone = [];
    for (const [i, cl] of set) { const x = i % W, y = (i / W) | 0, t = md[y][x];
      if (WALKC.has(cl) && (BLOCK.has(t) || t === 17)) badWalk.push([x, y, t, cl]);
      if (WALKC.has(cl)) continue;
      let touch = false; for (let dy = -1; dy <= 1 && !touch; dy++) for (let dx = -1; dx <= 1 && !touch; dx++) { const j = (y + dy) * W + x + dx; if (set.has(j) && WALKC.has(set.get(j))) touch = true; }
      if (!touch) badLone.push([x, y, cl]); }
    rec(`e ${key}: every revealed walkable cell is walkable in mapData`, badWalk.length === 0, `${set.size} explored; ${JSON.stringify(badWalk.slice(0, 5))}`);
    rec(`e ${key}: every revealed non-floor cell touches a revealed floor cell`, badLone.length === 0, JSON.stringify(badLone.slice(0, 5)));
    // lit floor joins up with her path through lit floor (8-neighbour): light did not cross a wall
    const pathCells = path_.filter(q => q[2] === key).map(q => q[1] * W + q[0]).filter(i => set.has(i) && WALKC.has(set.get(i)));
    const seen = new Set(pathCells), q = pathCells.slice();
    // she may stand where her sprite centre reads a wall row; the reveal floods from the floor under her
    for (const p of path_.filter(r => r[2] === key)) { const j = (p[1] + 1) * W + p[0]; if (set.has(j) && WALKC.has(set.get(j)) && !seen.has(j)) { seen.add(j); q.push(j); } }
    while (q.length) { const i = q.pop(), x = i % W, y = (i / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = (y + dy) * W + x + dx; if (!seen.has(j) && set.has(j) && WALKC.has(set.get(j))) { seen.add(j); q.push(j); } } }
    const cut = [...set].filter(([i, cl]) => WALKC.has(cl) && !seen.has(i)).map(([i]) => [i % W, (i / W) | 0]);
    rec(`e ${key}: all lit floor joins her path through lit floor (no light through walls)`, pathCells.length > 0 && cut.length === 0, `${pathCells.length} path cells, ${cut.length} cut off ${JSON.stringify(cut.slice(0, 5))}`);
    if (o.secrets) o.secrets(key, c, set, W);
  }
  return path_;
}
async function dungeonCase(page, o) {
  const s = L.save({ mapId: o.id, floor: o.floor || 1, x: o.at[0], y: o.at[1], flags: { ...L.allFlags(), ...F.ALLB, ...(o.flags || {}) }, inventory: F.INV, completedQuests: F.QUESTS });
  await X.boot(page, s); await F.settle(page); await F.dismiss(page, 12);
  await trackPath(page);
  const st = await AM(page);
  rec(`e ${o.id}: corner map on in the dungeon (under the floor label)`, st.kind === 'dng' && st.key === `${o.id}:${o.floor || 1}` && st.mode === 'corner', st);
  const lay = await page.evaluate(() => { const m = document.getElementById('qfh-map').getBoundingClientRect(), f = document.getElementById('qfh-floor'), fr = f.getBoundingClientRect();
    return { map: [m.top, m.height], floor: getComputedStyle(f).display !== 'none' ? [fr.top, fr.bottom, f.textContent] : null }; });
  rec(`e ${o.id}: the floor label stays, the map sits under it`, !!lay.floor && lay.map[0] >= lay.floor[1] && lay.map[1] > 140, lay);
  if (o.before) await o.before(page);
  const goalOf = t => page.evaluate(t => { const md = window.__PHASER_GAME__.scene.getScene('WorldMapScene').mapData; for (let y = 0; y < md.length; y++) for (let x = 0; x < md[0].length; x++) if (md[y][x] === t) return [x, y]; return null; }, t);
  if (o.walkTo) {
    // walk up to the stairs (a real walk), judge this floor, then step on
    // (GOTO's `near` still pushes on into the goal at the end, so aim at a floor cell two short of the stairs)
    const short = await page.evaluate(t => { const md = window.__PHASER_GAME__.scene.getScene('WorldMapScene').mapData; let g = null;
      for (let y = 0; y < md.length && !g; y++) for (let x = 0; x < md[0].length; x++) if (md[y][x] === t) { g = [x, y]; break; }
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const a = md[g[1] + dy] && md[g[1] + dy][g[0] + dx], b = md[g[1] + 2 * dy] && md[g[1] + 2 * dy][g[0] + 2 * dx], c = md[g[1] + 3 * dy] && md[g[1] + 3 * dy][g[0] + 3 * dx];
        if (a === 0 && b === 0 && c === 0) return [g[0] + 2 * dx, g[1] + 2 * dy]; } return g; }, o.walkTo);
    let g = null; for (let k = 0; k < 4; k++) { g = await page.evaluate(X.GOTO, { goal: short, maxMs: 60000 }); if (g.why === 'message') { await F.dismiss(page); continue; } break; }
    await F.dismiss(page, 12);
    const s1 = await AM(page);
    rec(`e ${o.id}: walked up to the stairs (real walk)`, s1.floor === (o.floor || 1), JSON.stringify({ g, at: s1.hero, floor: s1.floor }));
    if (s1.floor === (o.floor || 1)) await checkFloor(page, o);
    for (let k = 0; k < 4 && s1.floor === (o.floor || 1); k++) { g = await page.evaluate(X.GOTO, { goal: await goalOf(o.walkTo), maxMs: 60000 }); if (g.why === 'message') { await F.dismiss(page); continue; } break; }
    await page.waitForTimeout(1500); await L.noEncounters(page); await F.settle(page); await F.dismiss(page, 12);
    const s2 = await AM(page);
    rec(`e ${o.id}: walked down the stairs (real walk)`, s2.floor === (o.floor || 1) + 1, JSON.stringify({ g, floor: s2.floor }));
  }
  const path_ = await checkFloor(page, o);
  // full screen + floor buttons
  await page.waitForFunction(() => { const g = window.__PHASER_GAME__; return g.scene.isActive('WorldMapScene') && !g.scene.isActive('BattleScene'); }, null, { timeout: 30000 }).catch(() => {});
  await F.dismiss(page, 12);
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
  const full = await page.evaluate(() => { const A = window.__QOK_AUTOMAP__, cv = document.getElementById('qok-amfull-cv'), x = cv.getContext('2d'), d = x.getImageData(0, 0, cv.width, cv.height).data; let fl = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0xd9) < 4 && Math.abs(d[i + 1] - 0xc7) < 4 && Math.abs(d[i + 2] - 0x9c) < 4) fl++;
    return { mode: A.mode(), floors: A.floors(), title: document.getElementById('qok-amfull-title').textContent, label: document.getElementById('qfh-floor').textContent, fl }; });
  rec(`e ${o.id}: full screen map renders, titled with the floor label`, full.mode === 'full' && full.fl > 500 && full.title === full.label, JSON.stringify(full));
  const visited = [...new Set(path_.map(q => q[2]).filter(k => k.startsWith(o.id + ':')))].sort();
  const btn = full.floors.map(f => f.key).sort();
  rec(`e ${o.id}: floor buttons only for visited floors`, visited.length > 1 ? JSON.stringify(btn) === JSON.stringify(visited) && full.floors.filter(f => f.on).length === 1 : btn.length === 0, `visited ${visited}, buttons ${JSON.stringify(full.floors)}`);
  if (o.shotFull) await shotTo(page, o.shotFull);
  if (visited.length > 1) {
    const other = full.floors.find(f => !f.on);
    await page.locator(`#qok-amfull-floors button[data-key="${other.key}"]`).tap(); await page.waitForTimeout(400);
    const f2 = await page.evaluate(() => ({ floors: window.__QOK_AUTOMAP__.floors(), title: document.getElementById('qok-amfull-title').textContent }));
    rec(`e ${o.id}: tapping another visited floor shows it`, f2.floors.find(f => f.on).key === other.key && f2.title.endsWith(other.text), JSON.stringify(f2));
    if (o.shotOther) await shotTo(page, o.shotOther);
  }
  await page.locator('#qok-amfull-x').tap(); await page.waitForTimeout(400);
}
async function groupE1(page) {
  // the floor she plays is the rebuilt one (acts-dungeons manifest, 44x34); act1-dungeon-floors.json still holds the old 66x53
  // one, whose landing (60,12) is off this map: the game then puts her ON the mouth and the first step of the walk leaves
  const f = F.floorOf('coastalReef', 1), at = F.landing(f || A1['coastalReef-f1']);
  await dungeonCase(page, { id: 'coastalReef', at, walkTo: 9, shotCorner: 'dungeon-corner', shotFull: 'dungeon-full', shotOther: 'dungeon-full-other-floor' });
}
async function groupE2(page) {
  // banditHideout B1F beside a spike patch, then the long walk to the stairs down
  const fl = F.floorOf('banditHideout', 1), M = fl.mechanic, hide = new Set();
  for (const p of M.spikePatches || []) for (const c of p) hide.add(c.join(','));
  for (const w of M.wires || []) for (const c of w.cells) hide.add(c.join(','));
  // the wire is cut in the save: walking through a live one starts the bandits' ambush battle (the mechanic, not the map)
  const cut = {}; for (const w of M.wires || []) cut[`d2.banditHideout.f1.wire${w.id}.cut`] = true;
  await dungeonCase(page, { id: 'banditHideout', at: [25, 19], walkTo: 9, flags: cut, secrets: (key, c, set, W) => {
    if (key !== 'banditHideout:1') return;
    const seen = [...hide].map(s => s.split(',').map(Number)).filter(([x, y]) => set.has(y * W + x)), odd = seen.filter(([x, y]) => set.get(y * W + x) !== 1);
    rec('e banditHideout: trip wire and spike cells draw as plain floor', seen.length > 0 && odd.length === 0, `${seen.length} such cells explored, ${odd.length} not plain floor`);
  } });
}
async function groupE3(page) {
  // scorchedRuins B1F in front of the cracked wall (secret 0: crack x=16, rows 17-19; the room behind it is x 7-15)
  const fl = F.floorOf('scorchedRuins', 1), S = fl.mechanic.secrets[0];
  await dungeonCase(page, { id: 'scorchedRuins', at: S.front, secrets: (key, c, set, W) => {
    const crack = S.crack.filter(([x, y]) => set.has(y * W + x));
    rec('e scorchedRuins: the cracked wall is explored and drawn as wall', crack.length === 3 && crack.every(([x, y]) => set.get(y * W + x) === 2), `${crack.length} crack cells explored: ${JSON.stringify(crack.map(([x, y]) => set.get(y * W + x)))}`);
    let behind = 0; for (let y = 16; y <= 20; y++) for (let x = 7; x <= 15; x++) if (set.has(y * W + x)) behind++;
    rec('e scorchedRuins: nothing of the secret room behind it is revealed', behind === 0, `${behind} cells behind the crack explored`);
  } });
}
// ---------------------------------------------------------------- f
async function groupF(page) {
  await bootOw(page, {}, { 'qok-automap': '0' });
  const st = await page.evaluate(() => ({ off: window.__QOK_AUTOMAP__.off(), mode: window.__QOK_AUTOMAP__.mode() }));
  await page.waitForTimeout(400);
  const g = await cornerGeo(page), img = await F.grab(page), k = img.w / 390, sc = g.w / g.span;
  let fogN = 0, n = 0;
  for (let cy = g.sy + 1; cy < g.sy + g.span - 1; cy += 3) for (let cx = g.sx + 1; cx < g.sx + g.span - 1; cx += 3) { n++; if (isFog(F.px(img, (g.l + (cx - g.sx + .5) * sc) * k, (g.t + (cy - g.sy + .5) * sc) * k))) fogN++; }
  rec('f off: the corner overworld map is drawn in full (no fog)', st.off === true && n > 100 && fogN === 0, `${fogN}/${n} fog samples, ${JSON.stringify(st)}`);
  if (process.env.AM_BASE_URL) {
    const clip = { x: Math.round(g.l), y: Math.round(g.t), width: Math.round(g.w), height: Math.round(g.h) };
    const mine = await page.screenshot({ clip });
    const S2 = await L.launch({ dpr: 1 });
    const s = L.save({ mapId: 'overworld', x: 69, y: 262, flags: { ...L.allFlags(), ...F.ALLB }, inventory: F.INV, completedQuests: F.QUESTS });
    await L.bootSave(S2.page, s, { url: process.env.AM_BASE_URL }); await S2.page.waitForTimeout(1100);
    const base = await S2.page.screenshot({ clip }); await S2.browser.close();
    const diff = L.pngDiff(mine, base);
    rec('f off: the corner map is pixel-identical to the build without the automap', diff === 0, `${diff} pixels differ (base ${process.env.AM_BASE_URL})`);
  }
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(400);
  const a = await page.evaluate(() => ({ col: window.__PHASER_GAME__.scene.getScene('WorldMapScene').minimapCollapsed, cls: document.getElementById('qfh-map').classList.contains('collapsed') }));
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(400);
  const b = await page.evaluate(() => ({ col: window.__PHASER_GAME__.scene.getScene('WorldMapScene').minimapCollapsed, full: !!document.getElementById('qok-amfull') }));
  rec('f off: tapping the map folds and unfolds it as before; no full-screen map', a.col === true && a.cls && b.col === false && !b.full, JSON.stringify({ a, b }));
  await L.stick(page, 1, 0, 1500); await page.waitForTimeout(1500);
  const q = await page.evaluate(() => window.__GAME_STATE__.player.state.qokMap);
  rec('f off: nothing is written into the save state', q === undefined, JSON.stringify(q || null).slice(0, 80));
  const fl = F.floorOf('scorchedRuins', 1);
  const s = L.save({ mapId: 'scorchedRuins', floor: 1, x: fl.land.fromNext.x, y: fl.land.fromNext.y, flags: { ...L.allFlags(), ...F.ALLB }, inventory: F.INV, completedQuests: F.QUESTS });
  await X.boot(page, s, { extra: { 'qok-automap': '0' } }); await F.settle(page);
  const d = await page.evaluate(() => ({ map: getComputedStyle(document.getElementById('qfh-map')).display, floor: getComputedStyle(document.getElementById('qfh-floor')).display, label: document.getElementById('qfh-floor').textContent }));
  rec('f off: no map in a dungeon, the floor label as before', d.map === 'none' && d.floor !== 'none', JSON.stringify(d));
}
// ---------------------------------------------------------------- g
async function groupG(page) {
  await bootOw(page, { x: 69, y: 262 });
  const legs = [[1, 0], [0, 1], [-1, 0], [0, 1], [1, 0], [0, -1], [1, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [0, -1]];
  for (const [x, y] of legs) await L.stick(page, x, y, 3200);
  await page.waitForTimeout(1300);
  const r = await page.evaluate(() => { window.__QOK_AUTOMAP__.flush(); const q = window.__GAME_STATE__.player.state.qokMap, c = window.__QOK_AUTOMAP__.cells('overworld'); return { bytes: JSON.stringify(q).length, n: c.cells.length }; });
  rec('g after a long walk qokMap stays under 20 KB', r.n > 1500 && r.bytes < 20480, `${r.n} cells explored, qokMap ${r.bytes} B`);
  if (SHOTS && await page.locator('#qfh-map').isVisible()) { await page.locator('#qfh-map').tap(); await page.waitForTimeout(500); await shotTo(page, 'overworld-full-after-walk'); await page.locator('#qok-amfull-x').tap(); await page.waitForTimeout(300); await page.locator('#qfh-map').tap(); await page.waitForTimeout(500); await shotTo(page, 'overworld-corner-after-walk'); }
}
// ---------------------------------------------------------------- ja
async function groupJa(page) {
  for (const [lang, kj, want] of [['kana', false, 'せかいちず'], ['kanji', true, '世界地図']]) {
    await bootOw(page, { locale: 'ja', kanji: kj });
    await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
    const t = await page.evaluate(() => ({ mode: window.__QOK_AUTOMAP__.mode(), title: document.getElementById('qok-amfull-title').textContent, x: document.getElementById('qok-amfull-x').getAttribute('aria-label') }));
    rec(`ja ${lang}: full screen title`, t.mode === 'full' && t.title === want, JSON.stringify(t));
    await shotTo(page, `japanese-full-${lang}`);
  }
}

// ---------------------------------------------------------------- pin, portal
const GOLD = [0xc9, 0xa9, 0x61];
async function groupPin(page) {
  await bootOw(page, { x: 69, y: 262 });
  const w = await L.walkCells(page, [[70, 258], [70, 256]], { maxMs: 25000 });
  await page.waitForTimeout(900);
  const st = await AM(page);
  // gold pixels round the pin's spot on a canvas (pin cell centre; corner and full use their own geometry)
  const gold = sel => page.evaluate(([sel, G, pin]) => { const c = document.querySelector(sel), w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
    let px, py, k = c.width / c.getBoundingClientRect().width;
    if (sel === '#qfh-map-canvas') { const W = w.mapData[0].length, H = w.mapData.length, sx = Math.max(0, Math.min(W - 80, w.heroTileX - 40)), sy = Math.max(0, Math.min(H - 80, w.heroTileY - 40)), sc = c.width / 80; px = (pin[0] - sx + .5) * sc; py = (pin[1] - sy + .5) * sc; }
    else { const vw = innerWidth, vh = innerHeight, aw = vw - 20, ah = Math.max(40, vh - 64 - 20), W = w.mapData[0].length, H = w.mapData.length, sc = Math.min(aw / W, ah / H), X = Math.round((vw - W * sc) / 2), Y = Math.round(64 + (ah - H * sc) / 2);
      px = (X + (pin[0] + .5) * sc) * k; py = (Y + (pin[1] + .5) * sc) * k; }
    let n = 0; for (let y = Math.round(py - 3 * k); y <= Math.round(py + 3 * k); y++) for (let xx = Math.round(px - 3 * k); xx <= Math.round(px + 3 * k); xx++) { const i = (y * c.width + xx) * 4;
      if (Math.abs(d[i] - G[0]) < 14 && Math.abs(d[i + 1] - G[1]) < 14 && Math.abs(d[i + 2] - G[2]) < 14) n++; }
    return { n, at: [Math.round(px), Math.round(py)] }; }, [sel, GOLD, [69, 255]]);
  const seen = await page.evaluate(() => window.__QOK_AUTOMAP__.cells('overworld').cells.includes(255 * 320 + 69));
  const g1 = await gold('#qfh-map-canvas');
  rec('pin at Greenhollow\'s gate: the town pin (69,255) is explored and drawn on the corner map', seen && g1.n >= 4, `walk ${w.why}, hero ${st.hero}, pin explored ${seen}, ${g1.n} gold px at ${g1.at}`);
  await shotTo(page, 'overworld-corner-at-town');
  await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
  const g2 = await gold('#qok-amfull-cv');
  rec('pin ...and on the full-screen map', g2.n >= 4, `${g2.n} gold px at ${g2.at}`);
  await shotTo(page, 'overworld-full-at-town');
}
async function groupPortal(page) {
  for (const [lang, LG, want] of [['en', { locale: 'en', kanji: false }, 'Stormreach Isles'], ['kana', { locale: 'ja', kanji: false }, /^ストームリーチ[\s　]*しょとう$/], ['kanji', { locale: 'ja', kanji: true }, /^ストームリーチ[\s　]*諸島$/]]) {
    const s = L.save({ mapId: 'stormreachIsles', x: 20, y: 20, flags: { ...L.allFlags(), ...F.ALLB }, inventory: F.INV, completedQuests: F.QUESTS, locale: LG.locale, kanjiMode: LG.kanji });
    await L.bootSave(page, s); await settleMap(page);
    await page.locator('#qfh-map').tap(); await page.waitForTimeout(500);
    const t = await page.evaluate(() => ({ key: window.__QOK_AUTOMAP__.key(), mode: window.__QOK_AUTOMAP__.mode(), title: document.getElementById('qok-amfull-title').textContent }));
    rec(`portal ${lang}: the portal land's full map is titled with its name`, t.key === 'stormreachIsles' && t.mode === 'full' && (want instanceof RegExp ? want.test(t.title) : t.title === want), JSON.stringify(t));
    if (lang === 'en') await shotTo(page, 'portal-land-full');
  }
}

(async () => {
  const { browser, page, errors } = await (GROUP.startsWith('e') ? X.launchX() : L.launch({ dpr: 1 }));
  const run = { a: groupA, b: groupB, c: groupC, d: groupD, e1: groupE1, e2: groupE2, e3: groupE3, f: groupF, g: groupG, ja: groupJa, pin: groupPin, portal: groupPortal }[GROUP];
  try { await run(page); } catch (e) { rec(`${GROUP}: ran`, false, String(e && e.stack || e).slice(0, 400)); }
  const errs = (errors || []).filter(e => e.t === 'pageerror');
  rec(`${GROUP}: no page errors`, errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  await browser.close();
  U.finish(`automap-${GROUP}`);
})();
