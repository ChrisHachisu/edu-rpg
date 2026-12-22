'use strict';
// Dungeon looks, day 4, worker FD2 (2026-11-27). THE LOOK CHANGED, THE RULES DID NOT: these lines read the
// objects the game drew (pixels only where only the picture can tell) and time the warnings on the modules' own clocks.
//   storm-terrace.js     Stormreach: the stone glows (soft picture, no squares), same warning time, bolts on the terrace, clear of the HUD
//   guard-lanterns.js    Demon Barracks: a soft pool over exactly the lit cells, a drawn lantern with a glow
//   mirror-rooms.js      Demon Castle: the swap badge sits with the controls while a stick is on screen, over her head when none is
//   push-ice.js          Frostfall: the plinth lies under her, only the boulder sorts in front
//   drifting-blocks.js   Void Rift: the open join is a soft light, not a hard bar
//   matching-portals.js  Twilight Sanctum: the pool of every portal turns
//   glyph-plates.js      Desert Tomb: the order is a carved slab over the stele; pressed plates sink; no plate marked as next
//   cracked-walls.js     Scorched Ruins: ash drifts by the hint, toward the crack, never at the wall (a hint, not a marker)
//   sluice-wheels.js     Oasis Depths: a wheel in the dark is dark; state by the handle, wheel by its inlay shape
// Switch: localStorage qok-d4-looks=0 gives the old looks (FIELD_LS=qok-d4-looks=0 makes this check fail on a build that has them).
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5572/ node scripts/auto/checks/dungeon-looks-fd2.cjs [group ...]
//   groups: storm stormwalk guard mirror ice void portal glyph ash sluice   (default: all)
//   FD2_SHOTS=<dir>/ also saves the owner's pictures there (780 px wide JPEG), named <group>-<what>-<FD2_TAG>.jpg.
const fs = require('fs'), path = require('path');
const F = require('./field-lib.cjs');
const T = 48;
const want = process.argv.slice(2), on = g => !want.length || want.includes(g);
const fl = (id, n) => F.floorOf(id, n);
const sleep = (page, ms) => page.waitForTimeout(ms);
const SHOTS = process.env.FD2_SHOTS || '', TAG = process.env.FD2_TAG || 'after';
const st = expr => `(() => { const c = window.__QOK_DNG2__ && window.__QOK_DNG2__.ctx(); const S = c && c.state; return !!(${expr}); })()`;
const waitSt = (page, expr, ms = 30000) => page.waitForFunction(st(expr), null, { timeout: ms, polling: 30 }).then(() => true).catch(() => false);
async function seed(page, id, n, at, flags) { const p = await F.seedDungeon(page, id, n, at, flags ? { flags } : {}); await F.dismiss(page); return p; }
async function shot(page, name) {
  if (!SHOTS) return null;
  const png = path.join(F.OUT, `fd2-${name}.png`), jpg = path.join(SHOTS, `${name}-${TAG}.jpg`);
  await page.screenshot({ path: png });
  try { require('child_process').execFileSync('python3', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB");w,h=im.size;im=im.resize((780,round(h*780/w)),Image.LANCZOS) if w!=780 else im;im.save(sys.argv[2],quality=86)', png, jpg]); } catch (e) { F.info('shot failed', String(e).slice(0, 200)); }
  return jpg;
}
// a strip of frames side by side (each 390 px wide): one per condition (frozen there, see freeze) or, for a number, every `gap` ms
async function strip(page, name, conds, gap) {
  if (!SHOTS) return null;
  const files = [], n = Array.isArray(conds) ? conds.length : conds;
  for (let i = 0; i < n; i++) { const f = path.join(F.OUT, `fd2-${name}-${i}.png`);
    if (Array.isArray(conds)) { if (!(await freeze(page, conds[i]))) continue; await page.screenshot({ path: f }); await thaw(page); }
    else { await page.screenshot({ path: f }); if (i + 1 < n) await sleep(page, gap); }
    files.push(f); }
  const jpg = path.join(SHOTS, `${name}-strip${TAG === 'after' ? '' : '-' + TAG}.jpg`);
  try { require('child_process').execFileSync('python3', ['-c', 'import sys;from PIL import Image;fs=sys.argv[2:];ims=[Image.open(f).convert("RGB") for f in fs];w=390;ims=[i.resize((w,round(i.size[1]*w/i.size[0])),Image.LANCZOS) for i in ims];h=ims[0].size[1];o=Image.new("RGB",(w*len(ims)+6*(len(ims)-1),h),(255,255,255));[o.paste(im,(k*(w+6),0)) for k,im in enumerate(ims)];o.save(sys.argv[1],quality=86)', jpg, ...files]); } catch (e) { F.info('strip failed', String(e).slice(0, 200)); }
  return jpg;
}
// Freeze the mechanic at the first frame where `cond` (a function body over c, S, M) is true: from then on the module's
// tick gets dt = 0 (its clock, and everything it draws from it, stands still; the scene keeps rendering), so a screenshot
// on a loaded box shows that very moment. thaw() lets the clock run again. (Pausing the scene instead hides the HUD.)
async function freeze(page, cond, ms = 25000) {
  return page.evaluate(([cond, ms]) => new Promise(res => {
    const c = window.__QOK_DNG2__.ctx(), sc = c.scene, m = c.mod, f = new Function('c', 'S', 'M', cond); let done = false;
    if (!m.__fd2) { const orig = m.tick; m.tick = function (ctx, dt) { if (window.__fd2Stop) return undefined; return orig.call(this, ctx, window.__fd2Freeze ? 0 : dt); }; m.__fd2 = orig; }   // __fd2Stop: the tick does not run at all (a picture can then be changed by hand for one screenshot)
    window.__fd2Freeze = false;
    function step() { if (done) return; let ok = false; try { ok = f(c, c.state, c.state.M); } catch (e) {} if (ok) { done = true; window.__fd2Freeze = true; sc.events.off('postupdate', step); setTimeout(() => res(true), 120); } }
    sc.events.on('postupdate', step); setTimeout(() => { if (!done) { done = true; sc.events.off('postupdate', step); res(false); } }, ms);
  }), [cond, ms]);
}
const thaw = page => page.evaluate(() => { window.__fd2Freeze = false; });
// the texture's alpha at its border (max) and at given texture px
const texAlpha = (page, key, pts) => page.evaluate(([key, pts]) => {
  try { const sc = window.__QOK_DNG2__.ctx().scene, t = sc.textures.get(key).getSourceImage(), g = t.getContext('2d'), w = t.width, h = t.height, d = g.getImageData(0, 0, w, h).data; let border = 0;
    for (let i = 0; i < w; i++) border = Math.max(border, d[i * 4 + 3], d[((h - 1) * w + i) * 4 + 3]);
    for (let j = 0; j < h; j++) border = Math.max(border, d[(j * w) * 4 + 3], d[(j * w + w - 1) * 4 + 3]);
    return { w, h, border, at: (pts || []).map(p => d[(Math.min(h - 1, Math.max(0, Math.round(p[1]))) * w + Math.min(w - 1, Math.max(0, Math.round(p[0])))) * 4 + 3]) }; } catch (e) { return null; } }, [key, pts]);

// In-page helper (DL2): the game canvas alone (the renderer's own snapshot: no stick, tabs or HUD over it), kept in the page under a name.
const lib = page => page.evaluate(() => { if (window.__dl2) return; const g = window.__PHASER_GAME__, W = () => g.scene.getScene('WorldMapScene');
  window.__dl2 = { shots: {},
    snap: name => new Promise(res => g.renderer.snapshot(img => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const im = x.getImageData(0, 0, c.width, c.height), v = W().cameras.main.worldView; im.view = { x: v.x, y: v.y, k: c.width / v.width }; window.__dl2.shots[name] = im; res({ w: c.width, h: c.height, k: im.view.k }); })) }; });

// ---- Stormreach Spire (DC-02, DC-03; owner 10 Dec 2026: the whole floor is struck, all but a few small safe patches) ----
// Today's storm (module look 3, mode "patch"): each turn the whole stone floor glows and is struck, all but this turn's safe
// patches and the landings. What a child must be able to see is the same as before the change and is held here:
//   * the warning is a soft light, lies on every cell that will strike her, and is off every cell that is safe;
//   * it lasts the whole warning time, in every frame; the strike lights the stone; the bolts land on struck stone, clear of the HUD.
// The struck cells are the module's own rule (logic.struckCell: the call that hurts her), never the picture's.
const stormReady = 'S && S.ok !== false && S.mode === "patch" && S.spr && S.spr.look === 3 && S.spr.m';
const holdStorm = page => page.evaluate(() => { const S = window.__QOK_DNG2__.ctx().state; S.grace = 1e7; });      // not struck while the look is read (the strike rule is the mech probe's)
// the frame at which this turn's own warning (patches chosen) is at share a..b of its time
const warnAt = (a, b) => `const Tm = S.Tm, ph = c.mod.logic.pphase(Tm, S.tick), u = (ph.u - Tm.calm) / Tm.glow; return ph.glow && S.pick && S.pick.idx === ph.idx && u >= ${a} && u < ${b};`;
async function storm(page) {
  const f = fl('stormreachSpire', 1);
  await seed(page, 'stormreachSpire', 1, [10, 9]);
  F.ok(await waitSt(page, stormReady), 'Stormreach 1F: the terrace module is running (the patch storm)');
  await holdStorm(page);
  const r = await page.evaluate(() => { const S = window.__QOK_DNG2__.ctx().state, sp = S.spr; return { ms: S.ms, Tm: S.Tm, layers: ['wash', 'glow', 'hit'].map(k => ({ k, type: sp[k].type, key: sp[k].texture.key, cmds: (sp[k].commandBuffer || []).length })), sky: sp.sky.alpha }; });
  F.info('stormreach 1F', JSON.stringify(r));
  F.ok(r.layers.every(o => o.type === 'Image' && o.cmds === 0), 'Stormreach: the warning is not drawn as filled square cells (no rectangle layer)', r.layers.map(o => o.type + ':' + o.cmds).join(' '));
  const s0 = await texAlpha(page, r.layers[1].key, []);
  F.ok(s0 && s0.border <= 2, 'Stormreach: the glow is soft-edged (clear at its border, no square outline)', JSON.stringify(s0));
  // timing and bolts over two whole turns, on the module's own clock
  const run = await page.evaluate(() => new Promise(res => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, Tm = S.Tm, sc = c.scene, lg = c.mod.logic, turns = {}, bolts = []; let lastStrikes = S.strikes || 0, done = false;
    const hud = () => { const out = []; const cv = sc.sys.game.canvas, cr = cv.getBoundingClientRect(), v = sc.cameras.main.worldView, k = v.width / cr.width;
      for (const sel of ['#dpad', '#fieldTabs > *', '#qok-field-hud > *', '#qok-quest-hud']) for (const el of document.querySelectorAll(sel)) { const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.width * r.height > cr.width * cr.height * 0.5) continue;
        out.push([v.x + (r.left - cr.left) * k, v.y + (r.top - cr.top) * k, v.x + (r.right - cr.left) * k, v.y + (r.bottom - cr.top) * k, sel]); }
      return out; };
    function step() { const t = S.tick, ph = lg.pphase(Tm, t), live = S.pick && S.pick.idx === ph.idx, k = ph.idx, sp = S.spr;
      if (live) { const e = turns[S.seq] || (turns[S.seq] = { idx: k, first: null, last: null, frames: 0, shown: 0, strikeAt: null, hit: 0, sky: 0, calmBefore: false });
        if (ph.glow) { if (e.first === null) e.first = ph.u; e.last = ph.u; e.frames++; if (sp.glow.alpha > 0.1 && sp.wash.alpha > 0.1) e.shown++; }
        if (ph.strike) { if (e.strikeAt === null) e.strikeAt = ph.u; e.hit = Math.max(e.hit, sp.glow.alpha + sp.hit.alpha); e.sky = Math.max(e.sky, sp.sky.alpha); } }
      if (ph.calm && sp.glow.alpha > 0) turns.calmLit = (turns.calmLit || 0) + 1;
      if ((S.strikes || 0) !== lastStrikes) { lastStrikes = S.strikes; const v = sc.cameras.main.worldView;
        bolts.push({ list: S.lastBolts.map(b => b.slice()), struck: S.lastBolts.map(b => lg.struckCell(S.P, S.pick, Math.floor(b[0] / 48), Math.floor(b[1] / 48))), view: [v.x, v.y, v.right, v.bottom], hud: hud(), seq: S.seq }); }
      if (bolts.length >= 3 && ph.calm) fin(); }
    function fin() { if (done) return; done = true; sc.events.off('postupdate', step); res({ turns, bolts }); }
    sc.events.on('postupdate', step); setTimeout(fin, 60000); }));
  const calmLit = run.turns.calmLit || 0; delete run.turns.calmLit;
  const full = Object.values(run.turns).filter(e => e.first !== null && e.strikeAt !== null && e.first < r.Tm.calm + 0.5);
  F.info('stormreach turns', JSON.stringify(run.turns));
  F.ok(full.length >= 2 && full.every(e => e.strikeAt - e.first >= r.Tm.glow - 0.5) && r.Tm.glow * r.ms >= r.Tm.react + 2 * 48 / 221 * 1000, 'Stormreach: the warning lasts its whole time before every strike, and that is time to react and walk two cells', `${full.map(e => ((e.strikeAt - e.first) * r.ms).toFixed(0) + ' ms').join(' ')} vs ${(r.Tm.glow * r.ms).toFixed(0)} ms`);
  F.ok(full.length >= 2 && full.every(e => e.shown === e.frames && e.frames > 3) && calmLit === 0, 'Stormreach: the glow is on in every frame of the warning and off in the calm', full.map(e => `${e.shown}/${e.frames}`).join(' ') + `, ${calmLit} calm frames lit`);
  F.ok(full.length >= 2 && full.every(e => e.hit > 0.5), 'Stormreach: the strike itself lights the struck stones (a flash on the stones)', full.map(e => e.hit.toFixed(2)).join(' '));
  const terr = (x, y) => { const q = f.terrain[y]; return q ? q[x] : '#'; };
  let nb = 0, badCell = [], badHud = [], badView = [];
  for (const s of run.bolts) s.list.forEach((b, i) => { nb++; const [x, y, h] = b, cx = Math.floor(x / T), cy = Math.floor(y / T);
    if (!s.struck[i]) badCell.push([cx, cy, 'not struck']);
    for (let yy = y - h + 2; yy < y; yy += 8) { const ch = terr(cx, Math.floor(yy / T)); if (ch !== 'z' && ch !== '.') { badCell.push([cx, Math.floor(yy / T), ch, 'above']); break; } }
    if (x - 20 < s.view[0] || x + 20 > s.view[2] || y - h < s.view[1] || y > s.view[3]) badView.push([x, y, h]);
    for (const hb of s.hud) if (x + 20 > hb[0] && x - 20 < hb[2] && y > hb[1] && y - h < hb[3]) badHud.push([x, y, hb[4]]); });
  F.ok(run.bolts.length >= 2 && run.bolts.every(s => s.list.length >= 3), 'Stormreach: every strike throws several bolts on screen', run.bolts.map(s => s.list.length).join(' '));
  F.ok(nb > 0 && !badCell.length, 'Stormreach: every bolt lands on a stone that is struck (never on a safe patch or a landing) and stands over terrace stone, never over sky or wall', JSON.stringify(badCell.slice(0, 5)));
  F.ok(nb > 0 && !badView.length && !badHud.length, 'Stormreach: no bolt is drawn under the stick, the tabs or the HUD, nor cut by the screen edge', JSON.stringify({ hud: badHud.slice(0, 4), view: badView.slice(0, 4) }));
  // what the child sees: the game's own canvas in the calm and at the start, a third and two thirds into the warning (pulse at
  // its middle), cell by cell: every struck cell must have changed, every safe patch cell must look as it did in the calm
  await lib(page);
  const vis = {}; let base = false;
  if (await freeze(page, 'const ph = c.mod.logic.pphase(S.Tm, S.tick); return ph.calm && ph.u > 0.1 && !S.spr.bolts.some(b => b.visible) && S.spr.sky.alpha === 0;')) { await page.evaluate(() => window.__dl2.snap('calm')); base = true; await thaw(page); }
  for (const k of [0.95, 0.66, 0.33]) { if (!base || !(await freeze(page, warnAt(1 - k, 1 - k + 0.12)))) continue;
    vis[k] = await page.evaluate(async () => { const c = window.__QOK_DNG2__.ctx(), S = c.state, Tm = S.Tm, lg = c.mod.logic, clk = S.clk, sc = c.scene;
      const pul = t => { const ph = lg.pphase(Tm, t), ga = 0.2 + 0.8 * (ph.u - Tm.calm) / Tm.glow; return ph.glow ? Math.abs(Math.sin(t * (3 + 5 * ga))) : 9; };
      let mid = null; for (let i = 0; i <= 900 && mid === null; i++) for (const sg of [1, -1]) if (pul(S.tick + sg * i * 0.0005) < 0.02) { mid = sg * i * 0.0005; break; }
      if (mid !== null) S.clk += mid * S.ms; await new Promise(q => setTimeout(q, 160));
      await window.__dl2.snap('warn'); const A = window.__dl2.shots.warn, B = window.__dl2.shots.calm, v = A.view, out = { mid, struck: [], safe: [], moved: Math.abs(A.view.x - B.view.x) + Math.abs(A.view.y - B.view.y) }, h = c.hero(), soles = [Math.floor(h.x / 48), Math.floor(h.footY / 48)], safe = {}; S.pick.safe.forEach(q => { safe[q.join(',')] = 1; });
      for (let y = 0; y < S.P.H; y++) for (let x = 0; x < S.P.W; x++) { const hit = lg.struckCell(S.P, S.pick, x, y); if (!hit && !safe[x + ',' + y]) continue; if (Math.abs(x - soles[0]) <= 1 && y <= soles[1] + 1 && y >= soles[1] - 2) continue;
        const lo = hit ? 0.1 : 0.32, hi = 1 - lo; let d = 0, n = 0, in_ = true;                                  // (a patch's own edge fades into it: its heart is read)
        for (let wy = (y + lo) * 48; wy < (y + hi) * 48; wy += 2) for (let wx = (x + lo) * 48; wx < (x + hi) * 48; wx += 2) { if (hit && !c.maskFree(wx, wy)) continue;
          const px = Math.floor((wx - v.x) * v.k), py = Math.floor((wy - v.y) * v.k); if (px < 0 || py < 0 || px >= A.width || py >= A.height) { in_ = false; continue; } const o = (py * A.width + px) * 4; d += (Math.abs(A.data[o] - B.data[o]) + Math.abs(A.data[o + 1] - B.data[o + 1]) + Math.abs(A.data[o + 2] - B.data[o + 2])) / 3; n++; }
        if (in_ && n > 20) out[hit ? 'struck' : 'safe'].push([+(d / n).toFixed(1), x, y]); }
      S.clk = clk; return out; });
    await shot(page, `stormreach-warning-${k}`); await thaw(page); }
  const ks = Object.keys(vis), mean = a => +(a.reduce((s, q) => s + q[0], 0) / Math.max(1, a.length)).toFixed(1), sum = {};
  for (const k of ks) { const q = vis[k]; q.struck.sort((a, b) => a[0] - b[0]); q.safe.sort((a, b) => b[0] - a[0]); sum[k] = { struckCells: q.struck.length, mean: mean(q.struck), weakest: q.struck.slice(0, 3), safeCells: q.safe.length, brightestSafe: q.safe.slice(0, 2), moved: q.moved }; }
  F.info('stormreach: mean colour change per cell, calm against the warning at 95 %, 66 %, 33 % of its time left', JSON.stringify(sum));
  const OLD = { 0.95: 24.8, 0.66: 35.6, 0.33: 42.0 };                        // the old square cells' mean, measured the same way at the pulse's middle (see the 27 Nov history of this file)
  F.ok(ks.length === 3 && Object.keys(OLD).every(k => sum[k].struckCells >= 12 && sum[k].mean >= OLD[k] * 0.95), 'Stormreach: the warning is at least as visible as the old square cells at every stage', JSON.stringify({ now: ks.map(k => sum[k].mean), old: Object.values(OLD) }));
  F.ok(ks.length === 3 && ks.every(k => sum[k].struckCells >= 12 && sum[k].weakest[0][0] >= 12), 'Stormreach: the warning is seen on EVERY struck cell on screen (the weakest cell too)', ks.map(k => JSON.stringify(sum[k].weakest[0])).join(' '));
  const safeN = ks.reduce((a, k) => a + sum[k].safeCells, 0);
  F.ok(safeN > 0 && ks.every(k => !sum[k].safeCells || sum[k].brightestSafe[0][0] <= 0.35 * sum[k].mean), 'Stormreach: the safe patches stay dark while the rest glows (their heart changes less than a third as much)', ks.map(k => JSON.stringify(sum[k].brightestSafe[0] || null)).join(' '));
  if (SHOTS && await freeze(page, 'const ph = c.mod.logic.pphase(S.Tm, S.tick), u = ph.u - S.Tm.calm - S.Tm.glow; return ph.strike && S.pick && S.pick.idx === ph.idx && u > 0.4 && u < 1.2;')) { await shot(page, 'stormreach-strike'); await thaw(page); }
}

// ---- Stormreach: the warning over the walkable part of every struck cell (DL2 item 5) --------------
// The storm's soft picture is cut by the painted floor's brightness (artClip: the light stays off the sky beyond the
// terrace's painted edge). A darker floor picture could dim the warning INSIDE a cell that strikes her. On two floors, over
// two turns each, at every one of the 64 points of every struck cell where her soles may stand, the warning is at full
// strength; and the cells she is told are safe carry none of it in their middle.
const WARN_FULL = 0.9;                                                         // of the picture's full strength
async function stormwalk(page) {
  for (const n of [1, 2]) {
    const f = fl('stormreachSpire', n);
    await seed(page, 'stormreachSpire', n, n === 1 ? [10, 9] : F.landing(f));
    const up = await waitSt(page, stormReady + ' && S.spr.base && S.spr.base.clip', 30000);
    await holdStorm(page); const rs = [];
    for (let turn = 0; up && turn < 2; turn++) {
      if (!(await freeze(page, `if (window.__stSeq === S.seq) return false; ${warnAt(0.2, 0.8)}`))) break;
      rs.push(await page.evaluate(FULL => { const c = window.__QOK_DNG2__.ctx(), S = c.state, sp = S.spr, m = sp.m, P = S.P, lg = c.mod.logic, src = sp.tex.getSourceImage(), d = src.getContext('2d').getImageData(0, 0, src.width, src.height).data, sx = sp.glow.scaleX; window.__stSeq = S.seq;
        const al = (wx, wy) => { const tx = Math.floor((wx - m.x) / sx), ty = Math.floor((wy - m.y) / sx); return tx < 0 || ty < 0 || tx >= src.width || ty >= src.height ? 0 : d[(ty * src.width + tx) * 4 + 3]; };
        const out = { seq: S.seq, clip: sp.base.clip, cells: 0, pts: 0, weak: 0, weakCell: 0, min: 255, worst: null, safe: S.pick.safe.length, safeMax: 0 };
        for (let y = 0; y < P.H; y++) for (let x = 0; x < P.W; x++) { if (!lg.struckCell(P, S.pick, x, y)) continue; out.cells++; const w0 = out.weak;
          for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { const wx = x * 48 + (u + 0.5) * 6, wy = y * 48 + (v + 0.5) * 6; if (!c.maskFree(wx, wy)) continue; const a = al(wx, wy); out.pts++; if (a < out.min) { out.min = a; out.worst = [x, y, u, v]; } if (a < FULL * 255) out.weak++; } out.weakCell = Math.max(out.weakCell, out.weak - w0); }
        for (const q of S.pick.safe) out.safeMax = Math.max(out.safeMax, al(q[0] * 48 + 24, q[1] * 48 + 24)); return out; }, WARN_FULL));
      await thaw(page); }
    F.info(`stormreach ${n}F: the warning picture over the struck cells, two turns`, JSON.stringify(rs));
    F.ok(rs.length === 2 && rs.every(q => q.clip && q.cells > 0 && q.pts > q.cells * 8 && q.weakCell <= 1 && q.weak * 1000 <= q.pts), `Stormreach ${n}F: over the walkable part of every struck cell the warning is at full strength (the art cut dims nothing she can stand on)`,
      rs.map(q => `turn ${q.seq}: ${q.cells} cells, ${q.pts} walkable points, ${q.weak} under ${WARN_FULL * 100}%, at most ${q.weakCell} in a cell (weakest ${q.min}/255 at ${JSON.stringify(q.worst)})`).join('; ') || 'no warning caught');
    F.ok(rs.length === 2 && rs.every(q => q.safe >= 2 && q.safeMax <= 10), `Stormreach ${n}F: the middle of every safe patch cell carries no warning at all`, rs.map(q => `${q.safe} cells, brightest ${q.safeMax}/255`).join('; '));
  }
}

// put her soles at world px (x, y): the hero sprite moves with its own foot offset
const place = (page, x, y) => page.evaluate(([x, y]) => { const c = window.__QOK_DNG2__.ctx(), sc = c.scene, h = c.hero(), dy = h.footY - h.y;
  sc.hero.x = x; sc.hero.y = y - dy; sc.heroTileX = Math.floor(x / 48); sc.heroTileY = Math.floor(y / 48); return true; }, [x, y]);

// ---- Demon Barracks (DC-04; owner 10 Dec 2026: "The field should represent the enemies visual field.") --------------
// Today each guard's light is its field of view: one polygon, stopped by walls, and her soles inside it are what is seen.
// The child must be able to trust the picture: every spot that is lit catches her, every spot that catches her is lit.
async function guard(page) {
  const f = fl('demonBarracks', 5);
  await seed(page, 'demonBarracks', 5, F.landing(f));
  F.ok(await waitSt(page, 'S && S.ok && S.spr && S.spr.look === 3 && S.vis'), 'Demon Barracks 5F: the guard module is running (vision cones)');
  // two cells from where guard 0 stands. Being seen would start a battle: the module's grace is held for this read (the look only).
  const spot = await page.evaluate(() => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, M = S.M, p = M.guards[0].seq[0]; S.grace = 1e12; let best = null;
    for (let y = p[1] - 4; y <= p[1] + 4; y++) for (let x = p[0] - 4; x <= p[0] + 4; x++) { if (c.terrain(x, y) !== '.') continue;
      const d = Math.max(Math.abs(x - p[0]), Math.abs(y - p[1])); if (d < 2) continue; const k = d * 10 + Math.abs(y - p[1]); if (!best || k < best[2]) best = [x, y, k]; }
    return best; });
  F.info('barracks spot', JSON.stringify(spot));
  if (spot) { await place(page, spot[0] * T + 24, spot[1] * T + 30); await sleep(page, 900); }
  await lib(page);
  const looks = await page.evaluate(() => { const S = window.__QOK_DNG2__.ctx().state; return S.M.guards.filter(g => !g.gone).map(g => { const e = S.spr.g[g.id]; return { id: g.id, lamp: e.lamp.texture.key, halo: +e.halo.alpha.toFixed(2) }; }); });
  F.ok(looks.length > 0 && looks.every(g => g.lamp === 'd2b_lantern2' && g.halo >= 0.5), 'Barracks: every guard carries a drawn lantern with a glow', looks.map(g => `${g.lamp} ${g.halo}`).join('; '));
  // pictures against the rule, at 8 moments of the guards' beat: the game's canvas with the light and without it (hidden by
  // hand, the clock standing still). LIT is a change a child sees; read on a 6 px grid, 8 px off the cone's edge line.
  const LIT = 24, got = [], P = await page.evaluate(() => window.__QOK_DNG2__.ctx().state.M.period);
  for (let i = 0; i < 8; i++) { const a = Math.floor(P * i / 8);
    if (!(await freeze(page, `const a = ((S.tick % M.period) + M.period) % M.period; return a >= ${a} && a < ${a + 1.5};`, 40000))) continue;
    got.push(await page.evaluate(async LIT => { const c = window.__QOK_DNG2__.ctx(), S = c.state, M = S.M, sp = S.spr, D = window.__dl2, lg = c.mod.logic, wait = () => new Promise(q => setTimeout(q, 90)), h = c.hero();
      await wait(); await D.snap('on'); sp.light.setVisible(false); sp.edge.setVisible(false); await wait(); await D.snap('off'); sp.light.setVisible(true); sp.edge.setVisible(true);
      const A = D.shots.on, B = D.shots.off, v = A.view, polys = M.guards.filter(g => !g.gone).map(g => lg.visionPoly(c, M, g, S.tick)), out = { tick: +S.tick.toFixed(2), in: 0, dark: 0, out: 0, bright: 0, wall: 0, wallLit: 0, exDark: null, exBright: null, eyesOff: 0, minIn: 999, maxOut: 0 };
      const segD = (p, x, y) => { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ax = p[j][0], ay = p[j][1], bx = p[i][0], by = p[i][1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy)); } return m; };
      // the mean change over the 9 px round the point (one white fleck of the stone cannot get brighter), the strongest channel
      const lum = (A, B, v, x, y) => { const q = [0, 0, 0]; for (const j of [-4, 0, 4]) for (const i of [-4, 0, 4]) { const o = (Math.max(0, Math.min(A.height - 1, Math.floor((y + j - v.y) * v.k))) * A.width + Math.max(0, Math.min(A.width - 1, Math.floor((x + i - v.x) * v.k)))) * 4; for (let k = 0; k < 3; k++) q[k] += (A.data[o + k] - B.data[o + k]) / 9; } return Math.max(...q); };
      const cover = (x, y) => (Math.abs(x - h.x) < 36 && y > h.footY - 76 && y < h.footY + 10) || polys.some(p => Math.abs(x - p.eye[0]) < 48 && y > p.eye[1] - 70 && y < p.eye[1] + 34);
      for (const p of polys) if (p.eye[0] < v.x || p.eye[0] > v.x + A.width / v.k || p.eye[1] < v.y || p.eye[1] > v.y + A.height / v.k) out.eyesOff++;
      for (let wy = Math.ceil(v.y) + 3; wy < v.y + A.height / v.k - 3; wy += 6) for (let wx = Math.ceil(v.x) + 3; wx < v.x + A.width / v.k - 3; wx += 6) { if (cover(wx, wy)) continue;
        if (polys.some(p => segD(p, wx, wy) < 8)) continue; const seen = lg.seesAt(c, M, S.tick, wx, wy).length > 0;                                                   // the rule itself
        const d = lum(A, B, v, wx, wy), wall = c.terrain(Math.floor(wx / 48), Math.floor(wy / 48)) === '#';
        if (seen) { out.in++; out.minIn = Math.min(out.minIn, d); if (d < LIT) { out.dark++; out.exDark = out.exDark || [wx, wy, d]; } } else { out.out++; out.maxOut = Math.max(out.maxOut, d); if (d >= LIT / 2) { out.bright++; out.exBright = out.exBright || [wx, wy, d]; } }
        if (wall) { out.wall++; if (d >= LIT / 2) out.wallLit++; } }
      return out; }, LIT));
    if (i === 0 || i === 3) await shot(page, `barracks-light-${i}`); await thaw(page); }
  const tot = k => got.reduce((a, q) => a + q[k], 0);
  F.info('barracks 5F: the light on screen against the rule at 8 moments of the beat', JSON.stringify(got));
  F.ok(got.length === 8 && tot('in') > 400 && tot('dark') === 0, 'Barracks 5F: every spot where a guard sees her is lit on screen (nothing dark catches her)', `${tot('in')} seen points over ${got.length} moments, ${tot('dark')} not lit (dimmest +${Math.min(...got.map(q => q.minIn))} of 255)`);
  F.ok(got.length === 8 && tot('out') > 4000 && tot('bright') === 0, 'Barracks 5F: no spot outside a guard\'s sight is lit (the light is exactly its field of view)', `${tot('out')} unseen points, ${tot('bright')} lit (brightest +${Math.max(...got.map(q => q.maxOut))})`);
  F.ok(got.length === 8 && tot('wall') > 400 && tot('wallLit') === 0, 'Barracks 5F: the light does not shine through or into walls', `${tot('wall')} wall points, ${tot('wallLit')} lit`);
  // DC-04's lone lit cells and the cost, from the census's own spot (the floor's middle), one whole beat, every frame: the drawn
  // polygon is the tested one, a cone that is off the screen is not drawn, and no picture is uploaded.
  const mid = F.midCell(f, F.landing(f));
  await place(page, mid[0] * T + 24, mid[1] * T + 30); await sleep(page, 600);
  const beat = await page.evaluate(() => new Promise(res => { const c = window.__QOK_DNG2__.ctx(), S = c.state, M = S.M, sc = c.scene, L = S.spr.light, out = { frames: 0, stale: 0, fills: 0, maxFills: 0, wasted: 0, missing: 0, tex: 0, guards: M.guards.filter(g => !g.gone).length }; S.grace = 1e12;
    let n = 0, last = S.tick, total = 0, done = false; const fp = L.fillPoints; L.fillPoints = function () { n++; return fp.apply(this, arguments); };
    const tk = () => sc.textures.getTextureKeys().length, t0 = tk();
    function step() { total += ((S.tick - last) % M.period + M.period) % M.period; last = S.tick; out.frames++; if (S.drawnAt !== S.tick) out.stale++;
      const v = sc.cameras.main.worldView; let vis = 0; for (const id in S.vis) { const p = S.vis[id], xs = p.map(q => q[0]), ys = p.map(q => q[1]); if (Math.min(...xs) <= v.right && Math.max(...xs) >= v.x && Math.min(...ys) <= v.bottom && Math.max(...ys) >= v.y) vis++; }
      if (n > vis * 3) out.wasted++; if (n < vis * 3) out.missing++; out.fills += n; out.maxFills = Math.max(out.maxFills, n); n = 0; if (total > M.period + 1) fin(); }
    function fin() { if (done) return; done = true; sc.events.off('postupdate', step); L.fillPoints = fp; out.tex = tk() - t0; res(out); }
    n = 0; sc.events.once('postupdate', () => { n = 0; sc.events.on('postupdate', step); }); setTimeout(fin, 60000); }));
  F.info('barracks 5F, the census spot, one beat', JSON.stringify(beat));
  F.ok(beat.frames > 100 && beat.stale === 0 && beat.missing === 0, 'Barracks 5F: on every frame the light drawn is the field of view tested on that frame, for every cone that reaches the screen', `${beat.frames} frames, ${beat.stale} stale, ${beat.missing} with a cone missing`);
  F.ok(beat.fills > 0 && beat.wasted === 0 && beat.tex === 0, 'Barracks 5F: a cone off the screen is not drawn, and the light makes no new pictures', `${beat.fills} fills over ${beat.frames} frames (at most ${beat.maxFills}), ${beat.wasted} frames with an off-screen cone drawn, ${beat.tex} new textures`);
}

// ---- Demon Castle mirror rooms (DC-05) -----------------------------------------------------------
async function mirror(page) {
  const f = fl('demonCastle', 1), R = f.mechanic.rooms[0], at = F.nearestWalk(f, (R.rect[0] + R.rect[2]) >> 1, (R.rect[1] + R.rect[3]) >> 1);
  await seed(page, 'demonCastle', 1, at);
  F.ok(await waitSt(page, 'S && S.spr && S.swap === true'), 'Demon Castle 1F: inside the mirror room her controls are swapped');
  await sleep(page, 700);
  const read = (pg = page) => pg.evaluate(() => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, b = S.spr.badge, ch = document.getElementById('d2mSwapChip'), dp = document.getElementById('dpad'), tk = document.getElementById('a1mInteract');
    const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
    const h = c.scene.hero, db = dp ? dp.getBoundingClientRect() : null, tc = document.getElementById('touch-controls');
    return { swap: S.swap, badge: { visible: b.visible, alpha: +b.alpha.toFixed(2), dx: Math.round(b.x - h.x), dy: Math.round(b.y - h.y), depth: b.depth }, chip: ch ? { rect: rect(ch), op: +getComputedStyle(ch).opacity, shown: ch.checkVisibility ? ch.checkVisibility() : true } : null, dpad: rect(dp),
      stickOnScreen: !!(db && db.width > 20 && db.height > 20), touchControls: tc ? getComputedStyle(tc).display : null, view: [window.innerWidth, window.innerHeight], talk: tk && tk.classList.contains('a1m-show') ? rect(tk) : null };
  });
  const r = await read();
  F.info('demon castle 1F, in the mirror room', JSON.stringify(r));
  F.ok(!(r.badge.visible && r.badge.alpha > 0.05), 'Demon Castle: no swap badge floats over her head in the scene', JSON.stringify(r.badge));
  F.ok(r.chip && r.chip.op >= 0.9 && r.chip.shown, 'Demon Castle: the swap mark is shown with the controls while her controls are swapped', JSON.stringify(r.chip));
  const c = r.chip && r.chip.rect, d = r.dpad;
  F.ok(c && d && c[3] <= d[1] && c[3] >= d[1] - 60 && c[2] > d[0] && c[0] < d[2], 'Demon Castle: the swap mark sits just above the stick (where the Talk pill goes), not in the scene', JSON.stringify({ chip: c, dpad: d }));
  F.ok(!r.talk || !c || c[2] <= r.talk[0] || c[0] >= r.talk[2] || c[3] <= r.talk[1] || c[1] >= r.talk[3], 'Demon Castle: the swap mark never covers the Talk pill', JSON.stringify({ chip: c, talk: r.talk }));
  if (SHOTS) await shot(page, 'castle-mirror-swap');
  // out of the room: the mark fades away
  const out = F.nearestWalk(f, R.rect[0] - 4, (R.rect[1] + R.rect[3]) >> 1);
  if (out) { await place(page, out[0] * T + 24, out[1] * T + 30); await page.evaluate(() => { const c = window.__QOK_DNG2__.ctx(); c.state.latch = null; }); }
  await waitSt(page, 'S && S.swap === false', 8000); await sleep(page, 900);
  const r2 = await read();
  F.ok(r2.swap === false && (!r2.chip || r2.chip.op <= 0.05) && !(r2.badge.visible && r2.badge.alpha > 0.05), 'Demon Castle: outside the room the mark is gone', JSON.stringify(r2));
  // DL2 item 8: the chip lives in #touch-controls, which is display:none outside the touch media query (index.html). On a
  // screen with no stick the mark must stay over her head. Same room, a desktop-style page: 1280x800, a mouse, no touch.
  F.ok(r.stickOnScreen && r.view[0] === 390 && r.view[1] === 844 && r.chip && r.chip.op >= 0.9 && r.chip.shown && !(r.badge.visible && r.badge.alpha > 0.05), 'Demon Castle, 390x844 with the stick on screen: the swap mark is the chip by the stick, and only that', JSON.stringify({ view: r.view, stick: r.stickOnScreen, chip: r.chip, badge: r.badge }));
  const dctx = await page.context().browser().newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  try {
    await dctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; }); dctx.setDefaultTimeout(60000);
    const dp = await dctx.newPage();
    await seed(dp, 'demonCastle', 1, at);
    const sw = await waitSt(dp, 'S && S.spr && S.swap === true'); await sleep(dp, 900);
    const d = await read(dp);
    F.info('demon castle 1F, in the mirror room, desktop page', JSON.stringify(d));
    F.ok(sw && !d.stickOnScreen && d.touchControls === 'none', 'Demon Castle, desktop page (1280x800, no touch): the touch controls are not shown and her controls are swapped in the room', JSON.stringify({ swap: d.swap, touchControls: d.touchControls, dpad: d.dpad }));
    F.ok(sw && d.badge.visible && d.badge.alpha >= 0.9 && Math.abs(d.badge.dx) <= 2 && d.badge.dy < -20 && d.badge.dy > -50, 'Demon Castle, no stick on screen: the swap mark is shown over her head (it is not lost with the hidden controls)', JSON.stringify(d.badge));
    F.ok(!d.chip || !d.chip.shown || d.chip.op <= 0.05, 'Demon Castle, no stick on screen: no chip is drawn (one mark, not two)', JSON.stringify(d.chip));
  } finally { await dctx.close(); }
}

// ---- Frostfall Cavern push-ice (DC-10) -----------------------------------------------------------
async function ice(page) {
  const f = fl('frostfallCavern', 1), Rm = f.mechanic.rooms[0], b = Rm.blocks[0];
  const bx = (Rm.origin[0] + 2 * b[0]) * T, by = (Rm.origin[1] + 2 * b[1]) * T;   // the block's cell (96 px), top left
  await seed(page, 'frostfallCavern', 1, F.nearestWalk(f, Rm.origin[0] - 2, Rm.origin[1] + 2 * b[1] + 1) || F.landing(f));
  F.ok(await waitSt(page, 'S && S.spr && S.spr.blk'), 'Frostfall 1F: the push-ice module is running');
  await place(page, bx - 12, by + 52); await sleep(page, 700);
  const r = await page.evaluate(([bx, by]) => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, sc = c.scene, h = sc.hero, e = Object.values(S.spr.blk).find(o => o.visible && Math.abs(o.x - (bx + 48)) < 4);
    if (!e) return null;
    const hb = h.getBounds(), crop = e.isCropped && e._crop ? [e._crop.x, e._crop.y, e._crop.width, e._crop.height] : [0, 0, e.width, e.height];
    const x0 = e.x - e.displayWidth * e.originX + crop[0] * e.scaleX, y0 = e.y - e.displayHeight * e.originY + crop[1] * e.scaleY, x1 = x0 + crop[2] * e.scaleX, y1 = y0 + crop[3] * e.scaleY;
    // her body: the middle 60 % of her picture's width, from her head to her soles
    const bx0 = hb.x + hb.width * 0.2, bx1 = hb.right - hb.width * 0.2, ov = Math.max(0, Math.min(x1, bx1) - Math.max(x0, bx0)) * Math.max(0, Math.min(y1, hb.bottom) - Math.max(y0, hb.y));
    return { heroDepth: h.depth, blockDepth: e.depth, under: e.under ? { depth: e.under.depth, visible: e.under.visible, x: e.under.x, y: e.under.y } : null, front: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)],
      body: [Math.round(bx0), Math.round(hb.y), Math.round(bx1), Math.round(hb.bottom)], overlap: Math.round(ov), bodyArea: Math.round((bx1 - bx0) * hb.height) };
  }, [bx, by]);
  F.info('frostfall 1F, beside the block', JSON.stringify(r));
  F.ok(r && (r.blockDepth < r.heroDepth || r.overlap <= r.bodyArea * 0.04), 'Frostfall: standing left of the block, no part of her body is hidden by the block\'s floor plinth', r ? `${r.overlap} of ${r.bodyArea} px^2 of her body under a picture drawn in front of her` : 'no block');
  F.ok(r && (!r.under || (r.under.visible && r.under.depth < r.heroDepth && Math.abs(r.under.x - (bx + 48)) < 2)), 'Frostfall: the plinth (the whole block picture) still lies on the floor under her, at the block\'s place', r ? JSON.stringify(r.under) : '');
  if (SHOTS) await shot(page, 'frostfall-block');
}

// ---- Void Rift (DC-14) ---------------------------------------------------------------------------
async function voidr(page) {
  const f = fl('voidRift', 1), L0 = f.mechanic.gates[0].lanes[0];
  await seed(page, 'voidRift', 1, F.nearestWalk(f, L0.x - 3, L0.yCentre) || F.landing(f));
  F.ok(await waitSt(page, 'S && S.spr && S.gates && S.gates.some(G => G.joins && G.joins.length)', 30000), 'Void Rift 1F: a block docked (an open join)');
  await sleep(page, 200);
  const r = await page.evaluate(() => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, n = S.gates.reduce((a, G) => a + G.joins.length, 0), vis = S.spr.glow.filter(g => g.visible);
    return { joins: n, glows: vis.map(g => ({ type: g.type, key: g.texture ? g.texture.key : null, w: Math.round(g.displayWidth), h: Math.round(g.displayHeight), rot: +g.rotation.toFixed(2), a: +g.alpha.toFixed(2) })) };
  });
  F.info('void rift 1F', JSON.stringify(r));
  F.ok(r.glows.length === r.joins && r.joins > 0, 'Void Rift: one light per open join, exactly while it is open (rule unchanged)', `${r.glows.length} lights, ${r.joins} joins`);
  F.ok(r.glows.length > 0 && r.glows.every(g => g.type === 'Image' && g.key === 'd2b_joinglow'), 'Void Rift: the join is not drawn as a hard pale bar (a soft light picture instead)', r.glows.map(g => g.type + ':' + g.key).join(' '));
  const tx = await texAlpha(page, 'd2b_joinglow', [[16, 32]]);
  F.ok(tx && tx.border <= 16 && tx.at[0] >= 200, 'Void Rift: the join light fades out to both sides and both ends (no hard edge)', JSON.stringify(tx));
  // DL2 item 4: the light is the cue that she may step across, so it must be seen at least as well as the old 6 px bar.
  // The game canvas with the light and without it (the module stopped, the light hidden by hand), at the dimmest and the
  // brightest moment of the pulse, a join that has been open a while (no "just docked" boost), in the band 22 px either
  // side of the join: `changed` = canvas px whose colour differs by more than 24, `peak` = the largest brightness the
  // light adds, `core` = the mean it adds over the old bar's own 6 px.
  await lib(page);
  const meas = {};
  for (const [name, q] of [['low', 'Math.sin(S.tick * 2.6) < -0.94'], ['high', 'Math.sin(S.tick * 2.6) > 0.94']]) {
    const cond = `let open = false; S.gates.forEach(G => G.joins.forEach(x => { if (x.kind === "ledgeL") open = true; })); if (!open) { window.__jT = null; return false; } if (window.__jT == null) window.__jT = S.tick; const age = ((S.tick - window.__jT) % S.period + S.period) % S.period; return age > 3 && age < S.period / 2 && ${q};`;
    if (!(await freeze(page, cond, 45000))) continue;
    meas[name] = await page.evaluate(async () => {
      const c = window.__QOK_DNG2__.ctx(), S = c.state, D = window.__dl2, wait = () => new Promise(r => setTimeout(r, 90)); let e = null;
      S.gates.forEach(G => G.joins.forEach(x => { if (!e && x.kind === 'ledgeL') e = x.edge; })); if (!e) return null;
      const g0 = S.spr.glow.filter(g => g.visible).sort((p, q2) => Math.abs(p.x - e[0]) - Math.abs(q2.x - e[0]))[0];
      window.__fd2Stop = true; await wait(); await D.snap('A');
      const vis = S.spr.glow.filter(g => g.visible); vis.forEach(g => g.setVisible(false)); await wait(); await D.snap('B');
      // the old bar (6 px, 0xd8ccff, 0.55 + 0.35 sin) laid on the same painted stone at the same moment: the thing to beat, on today's picture
      const bar = c.scene.add.rectangle((e[0] + e[2]) / 2, (e[1] + e[3]) / 2, 6, e[3] - e[1], 0xd8ccff, 0.9).setDepth(g0.depth).setAlpha(0.55 + 0.35 * Math.sin(S.tick * 2.6)); bar.setBlendMode(1); await wait(); await D.snap('C'); bar.destroy();
      vis.forEach(g => g.setVisible(true)); window.__fd2Stop = false;
      const read = A => {
      const B = D.shots.B, v = A.view; let changed = 0, peak = 0, core = 0, nc = 0;
      for (let y = Math.max(0, Math.round((e[1] - 8 - v.y) * v.k)); y < Math.min(A.height, (e[3] + 8 - v.y) * v.k); y++) for (let x = Math.max(0, Math.round((e[0] - 22 - v.x) * v.k)); x < Math.min(A.width, (e[0] + 22 - v.x) * v.k); x++) { const o = (y * A.width + x) * 4;
        const d0 = A.data[o] - B.data[o], d1 = A.data[o + 1] - B.data[o + 1], d2 = A.data[o + 2] - B.data[o + 2], m = Math.max(Math.abs(d0), Math.abs(d1), Math.abs(d2)), l = (d0 + d1 + d2) / 3;
        if (m > 24) changed++; if (l > peak) peak = l;
        const wx = v.x + (x + 0.5) / v.k, wy = v.y + (y + 0.5) / v.k; if (Math.abs(wx - e[0]) <= 3 && wy > e[1] + 14 && wy < e[3] - 14) { core += l; nc++; } }
      return { changed, peak: Math.round(peak), core: nc ? +(core / nc).toFixed(1) : null }; };
      return { ...read(D.shots.A), old: read(D.shots.C), k: +D.shots.A.view.k.toFixed(3), alpha: g0 ? +g0.alpha.toFixed(2) : null, w: g0 ? Math.round(g0.displayWidth) : null, type: g0 ? g0.type : null, len: e[3] - e[1] };
    });
    await thaw(page);
  }
  F.info('void rift 1F: what the join light adds to the picture at the dimmest and the brightest moment of its pulse', JSON.stringify(meas));
  // (until 22 Dec the bar's numbers were constants taken on the old, darker block; the painted stone of 8 Dec is brighter, so any added light clips sooner: the bar is measured beside it now)
  const cmp = k => meas[k] ? { changedPerPx: +(meas[k].changed / meas[k].len).toFixed(2), peak: meas[k].peak, core: meas[k].core } : null, old = k => meas[k] ? { changedPerPx: +(meas[k].old.changed / meas[k].len).toFixed(2), peak: meas[k].old.peak, core: meas[k].old.core } : null, JOIN_OLD = { low: old('low'), high: old('high') }, now = { low: cmp('low'), high: cmp('high') };
  const asGood = k => now[k] && now[k].changedPerPx >= JOIN_OLD[k].changedPerPx && now[k].peak >= JOIN_OLD[k].peak * 0.97 && now[k].core >= JOIN_OLD[k].core * 0.97;
  F.ok(r.glows.every(g => g.type === 'Image') && asGood('low') && asGood('high'), 'Void Rift: the soft join light is at least as visible as the old 6 px bar (changed pixels, peak and core contrast, at the dimmest and the brightest moment of the pulse)', JSON.stringify({ now, oldBar: JOIN_OLD }));
  if (SHOTS) {                                                               // the picture: beside the join, the moment it is open
    const e = await page.evaluate(() => { const S = window.__QOK_DNG2__.ctx().state; for (const G of S.gates) for (const j of G.joins) if (j.kind === 'ledgeL') return j.edge; for (const G of S.gates) if (G.joins.length) return G.joins[0].edge; return null; });
    if (e) { await place(page, e[0] - 40, (e[1] + e[3]) / 2 + 10); await sleep(page, 500); }
    if (await freeze(page, 'return S.gates.some(G => G.joins.some(j => j.kind === "ledgeL"));', 30000)) { await sleep(page, 300); await shot(page, 'voidrift-join'); await thaw(page); }
  }
}

// ---- Twilight Sanctum portals (DC-23) ------------------------------------------------------------
async function portal(page) {
  const f = fl('twilightDungeon', 1), p0 = f.mech.find(m => m.kind === 'portal');
  await seed(page, 'twilightDungeon', 1, F.nearestWalk(f, p0.x - 2, p0.y) || F.landing(f));
  F.ok(await waitSt(page, 'S && S.spr && S.spr.length'), 'Twilight 1F: the portal module is running');
  const read = () => page.evaluate(() => { const S = window.__QOK_DNG2__.ctx().state; return S.spr.map((e, i) => ({ i, rot: e.pool ? e.pool.rotation : null, a: e.pool ? +e.pool.alpha.toFixed(2) : null, vis: e.pool ? e.pool.visible : null })); });
  const a = await read(); await sleep(page, 1500); const b = await read();
  const turn = a.map((x, i) => x.rot === null ? null : Math.abs(((b[i].rot - x.rot) + Math.PI * 3) % (Math.PI * 2) - Math.PI));
  F.info('twilight 1F pools', JSON.stringify({ a, b }));
  F.ok(turn.length > 0 && turn.every(t => t !== null && t > 0.6), 'Twilight: the pool of every portal turns (over a third of a turn... at least 0.6 rad in 1.5 s)', turn.map(t => t === null ? 'none' : t.toFixed(2)).join(' '));
  if (SHOTS) await strip(page, 'twilight-portal', 4, 500);
  // standing on a pad that she arrived on (asleep), it still turns, slower
  await place(page, p0.x * T + 24, p0.y * T + 30); await sleep(page, 2500);
  const c = await read(); await sleep(page, 1500); const d = await read();
  const t2 = c.map((x, i) => x.rot === null ? null : Math.abs(((d[i].rot - x.rot) + Math.PI * 3) % (Math.PI * 2) - Math.PI));
  F.ok(t2.length > 0 && t2.every(t => t !== null && t > 0.3), 'Twilight: after a hop (a pad asleep under her) every pool still turns', t2.map(t => t === null ? 'none' : t.toFixed(2)).join(' '));
}

// ---- Desert Tomb glyph plates (DB-07, DB-06) -----------------------------------------------------
async function glyph(page) {
  // (5F, the longest order, on the smallest phone too: there the map box lies where the slab stands and is put away while she reads)
  for (const [n, small] of [[1, 0], [5, 1], [5, 0]]) {
    const f = fl('desertTomb', n), vp = small ? { width: 375, height: 667 } : { width: 390, height: 844 }, on_ = small ? ' at 375x667' : '', tb = f.mech.find(m => m.kind === 'tablet');
    await page.setViewportSize(vp);
    await seed(page, 'desertTomb', n, F.nearestWalk(f, tb.x, tb.y + 2) || [tb.x, tb.y + 1]);
    F.ok(await waitSt(page, 'S && S.tablets && S.tablets.length'), `Desert Tomb ${n}F${on_}: the glyph module is running`);
    await place(page, tb.x * T + 24, (tb.y + 1) * T + 30); await sleep(page, 900);
    const r = await page.evaluate(([tx, ty]) => {
      const c = window.__QOK_DNG2__.ctx(), S = c.state, sc = c.scene, T0 = S.tablets.find(t => t.x === tx && t.y === ty), v = sc.cameras.main.worldView;
      const boxes = sc.children.list.filter(o => o.texture && /d2a_tabpanel/.test(o.texture.key) && o.visible && o.alpha > 0.05).length;
      const p = T0.panel[0], stele = S.sort.find(o => o.texture && /^(d2a_tablet|r2_tomb-stele)/.test(o.texture.key) && Math.abs(o.x - (tx * 48 + 24)) < 2);
      return { boxes, panelKey: p.texture.key, alpha: +p.alpha.toFixed(2), px: p.x, py: p.y, pw: p.displayWidth, ph: p.displayHeight, items: T0.panel.length, stele: stele ? stele.texture.key : null, steleTop: stele ? stele.y - stele.displayHeight * stele.originY : null,
        view: [v.x, v.right], order: T0.V.R.order, ord: T0.ord, slabTop: p.y - p.displayHeight / 2 - v.y, glyph: p.displayHeight - 22, hero: [sc.hero.x, sc.hero.y],
        hud: ['#dpad', '#fieldTabs > *', '#qok-field-hud > *', '#qok-quest-hud'].flatMap(q => [...document.querySelectorAll(q)]).filter(e => +getComputedStyle(e).opacity > 0.05).map(e => e.getBoundingClientRect()).filter(q => q.width > 4 && q.height > 4 && q.width * q.height < 150000).map(q => [q.left, q.top, q.right, q.bottom].map(Math.round)), slab: [p.x - p.displayWidth / 2 - v.x, p.y - p.displayHeight / 2 - v.y, p.x + p.displayWidth / 2 - v.x, p.y + p.displayHeight / 2 - v.y].map(Math.round) };
    }, [tb.x, tb.y]);
    F.info(`desert tomb ${n}F tablet`, JSON.stringify(r));
    const cx = tb.x * T + 24, clamped = r.px - r.pw / 2 <= r.view[0] + 8 || r.px + r.pw / 2 >= r.view[1] - 8;
    F.ok(r.boxes === 0 && /^(d2a|r2)_slab_/.test(r.panelKey) && r.items === 1, `Desert Tomb ${n}F${on_}: the order is not shown in a UI box (one carved slab instead)`, `${r.boxes} box(es), panel ${r.panelKey}`);
    F.ok(r.alpha >= 0.95 && (Math.abs(r.px - cx) <= 2 || clamped) && r.py + r.ph / 2 <= r.steleTop + 8 && r.py + r.ph / 2 >= r.steleTop - 40, `Desert Tomb ${n}F${on_}: the slab stands directly over the stele while she reads it`, `slab centre ${Math.round(r.px)},${Math.round(r.py)} h ${r.ph}, stele x ${cx} top ${r.steleTop}`);
    F.ok(r.slab[0] >= 0 && r.slab[2] <= vp.width && r.slab[1] >= 0 && r.glyph >= 24 && r.panelKey.split('_').pop().replace(/\.g$/, '') === r.ord.join('.') && r.hud.every(h => r.slab[2] <= h[0] || r.slab[0] >= h[2] || r.slab[3] <= h[1] || r.slab[1] >= h[3]),
      `Desert Tomb ${n}F${on_}: the whole order can be read while she stands at the tablet (every glyph of it, 24 px or more, on screen, no HUD box over it)`, JSON.stringify({ slab: r.slab, glyphRow: r.glyph, hud: r.hud, order: r.ord }));
    F.ok(/^(d2a_tablet2|r2_tomb-stele\.png)$/.test(r.stele || ''), `Desert Tomb ${n}F${on_}: the stele no longer carries glyphs of its own that contradict the order`, r.stele);
    if (SHOTS) await shot(page, `tomb-f${n}-tablet${small ? '-small' : ''}`);
  }
  // pressed plates: the first plate of the order lit (progress 1), she stands on another plate: both sink; every other plate looks the same
  const r = await page.evaluate(() => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, V = S.rooms[0]; V.n = 1; c.mod._paint ? c.mod._paint(c, V) : null;
    const keys = Object.keys(V.B.plates), lit = V.R.path[0].join(','), other = keys.find(k => k !== lit && V.R.path.findIndex(p => p.join(',') === k) !== 1) || keys.find(k => k !== lit);
    return { lit, other, p: V.B.plates[other] };
  });
  await page.evaluate(() => { const c = window.__QOK_DNG2__.ctx(); c.state.grace = 1e9; });           // standing on a wrong plate must not start the guardian here: this reads the look only
  await place(page, (r.p.x0 + r.p.x1) / 2, (r.p.y0 + r.p.y1) / 2); await sleep(page, 900);
  const q = await page.evaluate(([lit, other]) => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, V = S.rooms[0], out = {};
    for (const k in V.imgs) { const im = V.imgs[k], sk = V.sinks ? V.sinks[k] : null; out[k] = { tint: im.tintTopLeft, a: +im.alpha.toFixed(2), dy: Math.round(im.y - (V.B.plates[k].y0 + V.B.plates[k].y1) / 2), sink: sk ? +sk.alpha.toFixed(2) : null, glow: +V.glows[k].alpha.toFixed(2), scale: +im.scaleX.toFixed(2) }; }
    return { lit, other, plates: out };
  }, [r.lit, r.other]);
  F.info('desert tomb 5F plates (main room)', JSON.stringify(q));
  const P = q.plates, rest = Object.keys(P).filter(k => k !== q.lit && k !== q.other);
  F.ok(P[q.lit].sink >= 0.95 && P[q.lit].dy >= 2, 'Desert Tomb: a lit plate is drawn sunk (shadowed edge, glyph lower)', JSON.stringify(P[q.lit]));
  F.ok(P[q.other].sink >= 0.95, 'Desert Tomb: the plate under her soles is drawn pressed', JSON.stringify(P[q.other]));
  const same = rest.every(k => JSON.stringify(P[k]) === JSON.stringify(P[rest[0]]));
  F.ok(rest.length > 0 && same && P[rest[0]].sink === 0 && P[rest[0]].dy === 0, 'Desert Tomb: no unlit plate is marked (every one not lit and not under her looks the same: the next one is not shown)', JSON.stringify(rest.map(k => P[k])).slice(0, 300));
  if (SHOTS) await shot(page, 'tomb-plates');
}

// ---- Scorched Ruins draught (DB-15) --------------------------------------------------------------
async function ash(page) {
  const f = fl('scorchedRuins', 5), hint = f.mech.find(m => m.kind === 'hint' && m.type === 'draught in the ash'), sec = f.mechanic.secrets.find(q => q.id === hint.secret) || f.mechanic.secrets[hint.secret];
  await seed(page, 'scorchedRuins', 5, F.nearestWalk(f, hint.x + 2, hint.y) || F.landing(f));
  await place(page, (hint.x + 1) * T + 24, (hint.y + 2) * T + 30);           // a little below the crack's front: the crack at the screen's middle
  F.ok(await waitSt(page, 'S && S.hints && S.hints.length'), 'Scorched Ruins 5F: the crack module is running');
  // DL2 item 11 (owner: "secrets neither too hard nor too obvious: a faint crack plus a small hint"): the ash rises at the
  // HINT's cell and drifts toward the crack; nothing is drawn at the wall. The wall face on her side, from the plan:
  const cx0 = Math.min(...sec.crack.map(c => c[0])), cx1 = Math.max(...sec.crack.map(c => c[0])), cy0 = Math.min(...sec.crack.map(c => c[1])), cy1 = Math.max(...sec.crack.map(c => c[1]));
  const ddx = (cx0 + cx1) / 2 - sec.front[0], ddy = (cy0 + cy1) / 2 - sec.front[1], dir = Math.abs(ddx) >= Math.abs(ddy) ? [ddx > 0 ? 1 : -1, 0] : [0, ddy > 0 ? 1 : -1];
  const geo = { nx: -dir[0], ny: -dir[1], fx: dir[0] ? (dir[0] > 0 ? cx0 * T : (cx1 + 1) * T) : (cx0 + cx1 + 1) / 2 * T, fy: dir[1] ? (dir[1] > 0 ? cy0 * T : (cy1 + 1) * T) : (cy0 + cy1 + 1) / 2 * T, hx: hint.x * T + 24, hy: hint.y * T + 24 };
  const run = await page.evaluate(G => new Promise(res => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, sc = c.scene, h = S.hints.find(x => x.type === 'draught in the ash'); const t0 = performance.now(); let frames = 0, maxVis = 0, gusts = 0, lastN = 0;
    if (!h || !h.dr) return res({ none: true, objs: sc.children.list.filter(o => o.texture && o.texture.key === 'd2a_ashpuff').length });
    const D = h.dr, born = new Map(); let minClear = 1e9, minCentre = 1e9, birthMax = 0, toward = 0, seenMotes = 0, nearWall = 0;
    const tl = Math.hypot(G.fx - G.hx, G.fy - G.hy) || 1, ux = (G.fx - G.hx) / tl, uy = (G.fy - G.hy) / tl;       // from the hint toward the crack
    function step() { frames++; let n = 0;
      for (const m of D.motes) { const im = m.img; if (!im.visible) { born.delete(m); continue; } n++;
        const was = born.get(m);                                               // a mote is used again the moment its life ends: its start time tells one life from the next
        if (!was || was[2] !== m.t0) { if (S.t - m.t0 < 80) { born.set(m, [im.x, im.y, m.t0]); seenMotes++; birthMax = Math.max(birthMax, Math.hypot(im.x - G.hx, im.y - G.hy)); }
          else born.set(m, [null, null, m.t0]); }                              // (already in flight when the watch began: its start was not seen, its distance from the wall still counts)
        if (im.alpha <= 0.02) continue;                                        // not drawn (the first and the last moment of its life)
        const dist = (im.x - G.fx) * G.nx + (im.y - G.fy) * G.ny, clear = dist - im.displayWidth / 2;   // floor between its whole puff and the wall face
        if (clear < minClear) minClear = clear; if (dist < minCentre) minCentre = dist; if (clear < 24) nearWall++;
        const b = born.get(m); if (b[0] !== null) toward = Math.max(toward, (im.x - b[0]) * ux + (im.y - b[1]) * uy); }
      if (n > lastN + 2) gusts++; lastN = n; maxVis = Math.max(maxVis, n);
      if (performance.now() - t0 > 5600) { sc.events.off('postupdate', step); res({ frames, maxVis, gusts, depth: D.motes[0].img.depth, motes: seenMotes, minClear: Math.round(minClear), minCentre: Math.round(minCentre), nearWall, birthMax: Math.round(birthMax), toward: Math.round(toward), hintToWall: Math.round((G.hx - G.fx) * G.nx + (G.hy - G.fy) * G.ny) }); } }
    sc.events.on('postupdate', step);
  }), geo);
  F.info('scorched ruins 5F draught', JSON.stringify(run));
  F.ok(!run.none && run.maxVis >= 4, 'Scorched Ruins: ash visibly drifts on the floor by the hint (several motes at once)', `${run.maxVis || 0} motes at most`);
  F.ok(!run.none && run.motes >= 6 && run.nearWall === 0 && run.minClear >= 24, 'Scorched Ruins: no mote is drawn within half a cell of the wall face (its whole puff counted): the ash does not mark the wall', `nearest: ${run.minClear} px of floor between a puff and the wall face (its centre ${run.minCentre} px away); ${run.nearWall} mote-frames nearer than 24 px, ${run.motes} motes watched`);
  F.ok(!run.none && run.birthMax <= 40 && run.toward >= 12 && run.toward <= 80, 'Scorched Ruins: the ash rises in the hint\'s own cell and drifts a short way toward the crack, then is gone (a hint, not a trail to follow)', `born at most ${run.birthMax} px from the hint cell's centre; farthest drift toward the crack ${run.toward} px (the hint is ${run.hintToWall} px from the wall)`);
  F.ok(!run.none && run.depth < 3, 'Scorched Ruins: the ash lies on the floor (under her, no glow, no marker)', `depth ${run.depth}`);
  const ph = (a, b) => `return S.t % 2600 > ${a} && S.t % 2600 < ${b};`;
  // how much a breath changes the picture: screen px (at this dpr) that differ by more than 30 between the quiet moment just
  // before a breath and the breath at its fullest, inside the 4 x 4 cells in front of the crack (the census measured 100 to
  // 500 px over 4 s on the old picture)
  async function region() { const cam = await page.evaluate(() => { const v = window.__QOK_DNG2__.ctx().scene.cameras.main.worldView; return [v.x, v.y, v.width]; });
    const img = await F.grab(page), k = img.w / cam[2], out = []; const x0 = (sec.front[0] - 0.5) * T, y0 = (sec.front[1] - 1.5) * T;
    for (let y = y0; y < y0 + 4 * T; y += 1 / k) for (let x = x0; x < x0 + 4 * T; x += 1 / k) { const sx = (x - cam[0]) * k, sy = (y - cam[1]) * k; if (sx >= 0 && sy >= 0 && sx < img.w && sy < img.h) out.push(F.px(img, sx, sy)); }
    return out; }
  let moved = null;
  if (await freeze(page, ph(2480, 2580))) { const a1 = await region(); await thaw(page);
    if (await freeze(page, ph(600, 700))) { const a2 = await region(); await thaw(page); moved = 0;
      for (let i = 0; i < Math.min(a1.length, a2.length); i++) if (Math.max(Math.abs(a1[i][0] - a2[i][0]), Math.abs(a1[i][1] - a2[i][1]), Math.abs(a1[i][2] - a2[i][2])) > 30) moved++; } }
  F.info('scorched ruins: screen px in front of the crack that a breath changes (quiet vs fullest)', String(moved));
  F.ok(moved !== null && moved >= 250, 'Scorched Ruins: a breath of the draught changes the picture several times more than the old breathing patch did (old: about 50 px)', `${moved} px`);
  if (SHOTS) await strip(page, 'scorched-draught', [ph(250, 330), ph(650, 730), ph(1100, 1180), ph(1600, 1680)]);
}

// ---- Oasis Depths sluice wheels (DB-09) ----------------------------------------------------------
async function sluice(page) {
  const f = fl('oasisDepths', 4);
  await seed(page, 'oasisDepths', 4, F.landing(f));
  F.ok(await waitSt(page, 'S && S.wheels && S.wheels.length'), 'Oasis Depths 4F: the sluice module is running');
  await sleep(page, 900);
  const r = await page.evaluate(() => {
    const c = window.__QOK_DNG2__.ctx(), S = c.state, sc = c.scene, h = sc.hero, z = sc.cameras.main.zoom || 1;
    return S.wheels.map(w => ({ id: w.id, key: w.img.texture.key, dist: Math.round(Math.hypot(w.img.x - h.x, w.img.y - h.y) * z), tint: w.img.tintTopLeft & 0xff, base: w.base.tintTopLeft & 0xff, rot: +w.img.rotation.toFixed(2) }));
  });
  F.info('oasis depths 4F wheels', JSON.stringify(r));
  const far = r.filter(w => w.dist > 330), near = r.filter(w => w.dist < 100);
  F.ok(far.length > 0 && far.every(w => w.tint <= 40 && w.base <= 40), 'Oasis Depths: a wheel far outside her light is as dark as the floor around it (not bright in the black)', JSON.stringify(far));
  if (SHOTS) await shot(page, 'oasis-entry');
  // beside a wheel: undimmed
  const w1 = f.mechanic.wheels[0], nb = F.nearestWalk(f, w1.at[0], w1.at[1] + 1) || [w1.at[0], w1.at[1] + 1];
  await place(page, nb[0] * T + 24, nb[1] * T + 30); await sleep(page, 800);
  const r2 = await page.evaluate(() => { const c = window.__QOK_DNG2__.ctx(), S = c.state, h = c.scene.hero, z = c.scene.cameras.main.zoom || 1;
    return S.wheels.map(w => ({ id: w.id, dist: Math.round(Math.hypot(w.img.x - h.x, w.img.y - h.y) * z), tint: w.img.tintTopLeft & 0xff })); });
  const near2 = r2.filter(w => w.dist < 110);
  F.ok(near2.length > 0 && near2.every(w => w.tint >= 250), 'Oasis Depths: a wheel in her light is undimmed', JSON.stringify(r2));
  // painted wheels (r2_wheel1..3.png: red diamond, green disc, purple triangle on the hub, a pale handle on the marked spoke) over a
  // painted sluice (r2_housing-closed / -open: a shut gate or running water). Each wheel's own picture, and its state twice over.
  const st0 = await page.evaluate(() => { const c = window.__QOK_DNG2__.ctx(); return c.state.wheels.map(w => ({ id: w.id, key: w.img.texture.key, base: w.base.texture.key, rot: +w.img.rotation.toFixed(2) })); });
  F.ok(st0.length > 0 && st0.every(w => w.key === `r2_wheel${w.id}.png` || w.key === 'd2c_wheel2_' + w.id), 'Oasis Depths: each wheel names itself by its own inlay shape, not by colour alone', st0.map(w => w.key).join(' '));
  await page.evaluate(id => { const c = window.__QOK_DNG2__.ctx(); c.mod._apply(c, c.state.wheels.find(w => w.id === id), {}); }, w1.id); await sleep(page, 2600);   // the wheel's own turn (as the button does it)
  const st1 = await page.evaluate(() => { const c = window.__QOK_DNG2__.ctx(); return c.state.wheels.map(w => ({ id: w.id, base: w.base.texture.key, rot: +w.img.rotation.toFixed(2) })); });
  const b0 = st0.find(w => w.id === w1.id), b1 = st1.find(w => w.id === w1.id);
  F.ok(b0 && b1 && b0.base !== b1.base && Math.abs(Math.abs(b1.rot - b0.rot) - Math.PI) < 0.1, 'Oasis Depths: turning a wheel shows: its handle goes to the other side and the sluice under it opens or shuts', JSON.stringify({ before: b0, after: b1 }));
  if (SHOTS) await shot(page, 'oasis-wheels');
  const shapes = await page.evaluate(() => { const sc = window.__QOK_DNG2__.ctx().scene, out = {};
    for (const id of [1, 2, 3]) { try { const t = sc.textures.get('d2c_wheel2_' + id).getSourceImage(), d = t.getContext('2d').getImageData(17, 17, 14, 14).data; let s = ''; for (let i = 0; i < d.length; i += 4) s += d[i] > 150 && d[i + 1] < 120 ? 1 : 0; out[id] = s; } catch (e) { out[id] = null; } }
    return out; });
  return shapes;
}

const GROUPS = [['storm', storm], ['stormwalk', stormwalk], ['guard', guard], ['mirror', mirror], ['ice', ice], ['void', voidr], ['portal', portal], ['glyph', glyph], ['ash', ash], ['sluice', sluice]];
(async () => {
  const { browser, page, errors } = await F.L.launch({ dpr: +(process.env.FIELD_DPR || 2) });
  for (const [name, fn] of GROUPS) {
    if (!on(name)) continue;
    const e0 = errors.length;
    try { await fn(page); } catch (e) { F.ok(false, `${name}: check ran`, String(e && e.stack || e).slice(0, 300)); }
    const mine = errors.slice(e0).filter(e => e.t === 'pageerror');
    F.ok(!mine.length, `${name}: no page error while it ran`, JSON.stringify(mine.slice(0, 3)).slice(0, 400));
  }
  await browser.close();
  F.done('dungeon-looks-fd2');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
