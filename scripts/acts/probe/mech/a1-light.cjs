'use strict';
// Act 1 light mechanics (public/acts-dungeons/modules/a1-light.js, dq-tiles.js block "A1MECH light"):
//   WOODS  Whispering Woods Cave: a firefly pulse runs from the middle of the cave to the stairs down
//          (last floor: the boss) on a fixed 3.2 s beat, above the fog, with no trigger.
//   MISTY  Misty Grotto: torches lying on the floor are picked up by walking over them; each grows her
//          light. Chris 10 Dec: per floor, every floor starts pitch black (8 fog px), first torch 18,
//          then up to 34, the floor's last torch 110 (most of the screen); f2/f3 get an extra torch by the stairs.
// A seeded save inside each floor (continued from the title), then the real stick: every floor is
// walked to its stairs (or to the boss) with the mechanic on. Kill switches qok-a1mech-woods / -misty = '0'.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5611/ PROBE_OUT=<dir> \
//     node scripts/acts/probe/mech/a1-light.cjs [woods|misty]
// A1MECH_FORCE_OFF=1 sets both kill switches on the "on" runs too: every mechanic check must then FAIL.
// Screenshots: PROBE_SHOTS (default /mnt/project-files/edu-rpg/a1mech/) <woods|misty>/NN-tag.png
const fs = require('fs'), path = require('path');
const L = require('../lib.cjs');
const ROOT = path.resolve(__dirname, '../../../..');
const PILOT = fs.readFileSync(path.join(__dirname, '_a-pilot.js'), 'utf8');
// A1D2 (11 Dec): by default the floors are the acts-dungeons ones (manifest, act:1); A1D2=0 runs the old
// baked floors with localStorage qok-a1d2='0' (today's game). On a new floor the torches are the plan's
// mechanic objects (fl.mech) and there is no EXTRA torch.
const OLD = process.env.A1D2 === '0';
const floors = OLD ? JSON.parse(fs.readFileSync(path.join(ROOT, 'public/act1-dungeon-floors.json'), 'utf8')).floors
  : JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-dungeons/manifest.json'), 'utf8')).floors;
const MISTY_FLOORS = OLD ? [1, 2, 3] : [1, 2, 3, 4, 5];
const torchesOf = fl => (fl.mech || []).concat(fl.assets).filter(a => a.kind === 'torch');
const A1D2LS = OLD ? { 'qok-a1d2': '0' } : {};
const SHOTS = process.env.PROBE_SHOTS || '/mnt/project-files/edu-rpg/a1mech/';
const FORCE_OFF = process.env.A1MECH_FORCE_OFF === '1';
const ONLY = process.argv[2] || 'all';
const rows = []; let fail = 0, nShot = 0;
const rec = (name, ok, note) => { if (!ok) fail++; rows.push({ name, ok, note });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note !== undefined ? ' -- ' + (typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 400) : ''}`); };

function spot(key) {                       // where she stands on arrival: beside the way in
  const fl = floors[key], a = fl.assets.find(x => x.kind === 'mouth') || fl.assets.find(x => x.kind === 'stairsUp');
  const ld = !OLD && fl.land && (fl.land.mouth || fl.land.fromPrev); if (ld) return [ld.x, ld.y];   // a new floor's own baked landing
  for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2], [0, -2]]) {
    const x = a.x + dx, y = a.y + dy; if (fl.rows[y] && fl.rows[y][x] === '.' && !fl.assets.some(b => b.x === x && b.y === y)) return [x, y]; }
  throw new Error('no spot ' + key);
}
async function boot(page, map, floor, ls, at) {
  const key = `${map}-f${floor}`, [x, y] = at || spot(key);
  await L.bootSave(page, L.save({ mapId: map, floor, x, y }), { extra: { ...A1D2LS, ...(ls || {}) }, settle: 3000 });
  await page.evaluate(PILOT);
  // the pilot asks __QOK_DNG2__ (an Acts 2-5 floor's context) where she may stand; on an Act 1 floor ask the same mover through the host
  await page.evaluate(() => { const D = window.__QOK_DNG2__, H = window.__A1MECH_HOST__, w = () => window.__PHASER_GAME__.scene.getScene('WorldMapScene');
    const f0 = D.free, d0 = D.footDy; D.free = (x, y) => D.ctx() ? f0(x, y) : H.free(w(), x, y); D.footDy = () => D.ctx() ? d0() : H.footDy(w());
    window.__A1SFX = []; const a = window.__QOK && window.__QOK.audio; if (a && !a.__a1rec) { a.__a1rec = 1; const o = a.playSfx; a.playSfx = function (n) { window.__A1SFX.push(n); return o.apply(this, arguments); }; } });
  const ok = await page.waitForFunction(() => { const s = window.__A1LIGHT__ && window.__A1LIGHT__.state(); return s && s.ready; }, null, { timeout: 30000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(400); await L.noEncounters(page);
  return ok;
}
const st = page => page.evaluate(() => window.__A1LIGHT__ ? window.__A1LIGHT__.state() : null);
const glowsVisible = page => page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return w.children.list.filter(o => o.texture && o.texture.key === 'a1mechGlow' && o.visible && o.alpha > 0.01).length; });
async function shot(page, dir, tag) { const d = path.join(SHOTS, dir) + '/'; fs.mkdirSync(d, { recursive: true }); nShot++;
  const f = d + String(nShot).padStart(2, '0') + '-' + tag + '.png'; await page.screenshot({ path: f }).catch(() => {}); return f; }
const go0 = (page, goal, opts = {}) => page.evaluate(([g, o]) => window.__A.go(g, o), [goal, opts]);
// The pilot plans on a 12 px lattice and cannot thread a few diagonal necks the real mover glides
// through (mistyGrotto f1 (27,12)->(26,10) is one; the same on the unmodified build). There it
// falls back to what a player does: hold the stick cell by cell along the floor plan's route.
async function go(page, goal, opts = {}) {
  let r = await go0(page, goal, opts); if (r.ok || r.why !== 'no-path') return r;
  const cell = goal.cell || goal.centre || goal.beside;
  const pts = await page.evaluate(([gc, avoid]) => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), md = w.mapData, A = window.__A, fd = A.fdy();
    const W = md[0].length, H = md.length, sx = Math.floor(w.hero.x / 48), sy = Math.floor((w.hero.y + fd) / 48), av = new Set(avoid || []);
    const ok = (x, y) => x >= 0 && y >= 0 && x < W && y < H && md[y][x] !== 1 && !av.has(x + ',' + y), prev = new Map([[sx + ',' + sy, null]]), q = [[sx, sy]];
    for (let h = 0; h < q.length; h++) { const [x, y] = q[h]; if (x === gc[0] && y === gc[1]) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (prev.has(k) || !(ok(nx, ny) || (nx === gc[0] && ny === gc[1]))) continue; prev.set(k, [x, y]); q.push([nx, ny]); } }
    if (!prev.has(gc[0] + ',' + gc[1])) return null; const out = []; let c = gc; while (c) { out.push([c[0] * 48 + 24, c[1] * 48 + 24 - fd]); c = prev.get(c[0] + ',' + c[1]); }
    return out.reverse().slice(1, -1); }, [cell, opts.avoid]);
  if (!pts) return r;
  const d = await page.evaluate(([p, o]) => window.__A.drive(p, o), [pts, { tol: 14, maxMs: opts.maxMs || 120000 }]);
  if (d.why === 'changed' || d.why === 'scene' || d.why === 'message') return { ...d, via: 'stick along the floor plan' };
  r = await go0(page, goal, opts); return { ...r, via: 'stick along the floor plan, then ' + d.why };
}
const where = page => page.evaluate(() => window.__A.state());

async function woods(page) {
  const on = FORCE_OFF ? { 'qok-a1mech-woods': '0' } : {};
  for (const f of [1, 2, 3]) {
    const key = `whisperingWoodsCave-f${f}`, fl = floors[key];
    const tgt = fl.assets.find(a => a.kind === 'stairsDown') || fl.assets.find(a => a.kind === 'boss');
    const ready = await boot(page, 'whisperingWoodsCave', f, on);
    let s = await st(page), W = s && s.woods;
    rec(`woods f${f}: the pulse exists`, ready && !!W && W.path.length >= 2 && W.flies >= 13, W ? { origin: W.origin, cells: W.path.length, flies: W.flies } : s);
    if (!W) { continue; }
    const end = W.path[W.path.length - 1];
    rec(`woods f${f}: the pulse ends at the ${tgt.kind} cell`, end[0] === tgt.x && end[1] === tgt.y && W.target.kind === tgt.kind, { end, target: [tgt.x, tgt.y, tgt.kind] });
    const bad = await page.evaluate(([path, rws]) => { const sc = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), L1 = window.__A1LIGHT__, out = [];
      for (let i = 0; i < path.length; i++) { const [x, y] = path[i];
        if (i < path.length - 1 && (rws[y][x] === '#' || !L1.walkable(sc, x, y))) out.push(['cell', x, y]);
        if (i && Math.abs(x - path[i - 1][0]) + Math.abs(y - path[i - 1][1]) !== 1) out.push(['jump', x, y]); }
      return out; }, [W.path, fl.rows]);
    rec(`woods f${f}: the pulse crosses only walkable cells (the last is the ${tgt.kind} itself)`, bad.length === 0, bad.length ? bad : `${W.path.length - 1} cells walkable, steps adjacent`);
    // the beat: phase wraps every 3.2 s, fireflies are lit in every pulse, and drawn above the fog (depth 8)
    const tr = await page.evaluate(async () => { const out = []; const t0 = performance.now();
      while (performance.now() - t0 < 7600) { const s = window.__A1LIGHT__.state(); out.push([performance.now() - t0, s.pulses, s.woods.lit, Math.min(...s.woods.visible.map(v => v.depth).concat([99]))]); await new Promise(r => setTimeout(r, 50)); }
      return out; });
    const wraps = []; for (let i = 1; i < tr.length; i++) if (tr[i][1] !== tr[i - 1][1]) wraps.push(tr[i][0]);
    const gaps = wraps.slice(1).map((t, i) => +((t - wraps[i]) / 1000).toFixed(2));
    const litPer = {}; for (const r of tr) litPer[r[1]] = Math.max(litPer[r[1]] || 0, r[2]);
    const minDepth = Math.min(...tr.map(r => r[3]));
    rec(`woods f${f}: it repeats on its own on the 3.2 s beat`, wraps.length >= 2 && gaps.every(g => Math.abs(g - 3.2) < 0.2) && Object.values(litPer).filter(n => n > 0).length >= 2, { wraps: wraps.length, gaps, litPerPulse: litPer });
    rec(`woods f${f}: fireflies are drawn above the fog`, minDepth > 8 && minDepth < 99, { minDepth });
    // a picture at full pulse from a spot on the route
    // stand where the most of the route is on screen but outside her light (the phone screen is 390 px
    // wide and her light 204 px, so that stretch lies above or below her); any floor cell will do
    let mid = W.path[Math.min(3, W.path.length - 1)], best = 0;
    for (let y = 0; y < fl.height; y++) for (let x = 0; x < fl.width; x++) {
      if (fl.rows[y][x] !== '.' || fl.assets.some(q => Math.abs(q.x - x) <= 1 && Math.abs(q.y - y) <= 1)) continue;
      const n = W.path.filter(q => Math.abs(q[0] - x) * 48 <= 160 && (q[1] - y) * 48 >= -280 && (q[1] - y) * 48 <= 170 && Math.hypot(q[0] - x, q[1] - y) >= 5).length;
      if (n > best) { best = n; mid = [x, y]; } }
    await boot(page, 'whisperingWoodsCave', f, on, mid);
    await page.waitForFunction(() => { const s = window.__A1LIGHT__.state(); return s.woods && s.phase > 0.9 && s.phase < 1.3; }, null, { timeout: 8000 }).catch(() => {});
    await shot(page, 'woods', `f${f}-pulse`);
    // visible on screen: a firefly's screen spot is brighter than the same spot between pulses
    const vis = await page.evaluate(async () => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), cam = w.cameras.main;
      for (let k = 0; k < 200; k++) { const s = window.__A1LIGHT__.state(), hx = w.hero.x - cam.scrollX, hy = w.hero.y - cam.scrollY, v = s.woods.visible.filter(q => q.a > 0.6).map(q => [Math.round(q.x - cam.scrollX), Math.round(q.y - cam.scrollY)]).filter(p => p[0] > 20 && p[0] < 370 && p[1] > 100 && p[1] < 590 && !(p[0] < 170 && p[1] < 300) && Math.hypot(p[0] - hx, p[1] - hy) > 215);
        if (v.length) return v; await new Promise(r => setTimeout(r, 30)); } return []; });
    if (vis.length) {
      const a = L.decodePng(await page.screenshot());
      await page.waitForFunction(() => window.__A1LIGHT__.state().woods.lit === 0, null, { timeout: 5000 }).catch(() => {});
      const b = L.decodePng(await page.screenshot());
      const lum = (P, x, y) => { let n = 0, sum = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const o = ((y + j) * P.w + (x + i)) * P.bpp; sum += P.data[o] + P.data[o + 1] + P.data[o + 2]; n++; } return sum / n / 3; };
      const d = vis.map(([x, y]) => +(lum(a, x, y) - lum(b, x, y)).toFixed(1));
      rec(`woods f${f}: fireflies show through the darkness (on screen, outside her light)`, Math.max(...d) > 25, { brighterBy: d });
    } else rec(`woods f${f}: fireflies show through the darkness (on screen, outside her light)`, false, 'no firefly came on screen outside her light');
    // finishable: walk from the way in to the stairs (the boss on the last floor) with the pulse on
    await boot(page, 'whisperingWoodsCave', f, on);
    const r = tgt.kind === 'stairsDown' ? await go(page, { centre: [tgt.x, tgt.y] }, { hold: 900, maxMs: 120000 }) : await go(page, { beside: [tgt.x, tgt.y], reach: 16 }, { maxMs: 120000 });
    await page.waitForTimeout(1500); const p = await L.pos(page);
    rec(`woods f${f}: finishable, she walks to the ${tgt.kind}`, tgt.kind === 'stairsDown' ? (p.floor === f + 1) : (r.ok && (r.why === 'arrived' || r.why === 'scene' || r.why === 'message')), { walk: r.why, now: [p.map, p.floor, p.x, p.y] });
  }
  // kill switch
  await boot(page, 'whisperingWoodsCave', 1, { 'qok-a1mech-woods': '0' });
  await page.waitForTimeout(3500);
  const s = await st(page), g = await glowsVisible(page);
  rec('woods: switch off (qok-a1mech-woods=0) = no pulse', !!s && !s.woods && g === 0, { woods: s && s.woods, glowsVisible: g });
  await shot(page, 'woods', 'f1-switch-off');
}

// Chris 10 Dec: light is per floor (every floor starts pitch black), small first step, the floor's last torch lights most of it.
const rf = (n, tot) => n <= 0 ? 8 : (n >= tot ? 110 : (tot <= 2 ? 18 : 18 + (34 - 18) * (n - 1) / (tot - 2)));
const EXTRA = OLD ? { 'mistyGrotto-f2': [43, 5], 'mistyGrotto-f3': [8, 5] } : {};
async function misty(page) {
  const on = FORCE_OFF ? { 'qok-a1mech-misty': '0' } : {};
  for (const f of MISTY_FLOORS) {
    const key = `mistyGrotto-f${f}`, fl = floors[key], torches = torchesOf(fl).concat(EXTRA[key] ? [{ kind: 'torch', x: EXTRA[key][0], y: EXTRA[key][1], extra: true }] : []);
    const tgt = fl.assets.find(a => a.kind === 'stairsDown') || fl.assets.find(a => a.kind === 'boss');
    const ready = await boot(page, 'mistyGrotto', f, on);
    let s = await st(page), M = s && s.misty;
    rec(`misty f${f}: ${torches.length} torches lie on the floor, light starts dark at ${rf(0, torches.length)}`, ready && !!M && M.torches.length === torches.length && torches.length >= 3 && s.R === rf(0, torches.length) && s.base === 34, M ? { torches: M.torches.length, R: s.R } : s);
    if (!M) continue;
    const bad = await page.evaluate(([ts, rws]) => { const sc = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), L1 = window.__A1LIGHT__;
      return ts.filter(t => rws[t.y][t.x] === '#' || !L1.walkable(sc, t.x, t.y)).map(t => [t.x, t.y]); }, [torches, fl.rows]);
    rec(`misty f${f}: every torch is on a walkable cell`, bad.length === 0, bad.length ? bad : torches.map(t => [t.x, t.y]));
    if (f === 1) await shot(page, 'misty', `f${f}-start-dark`);
    // walk to each torch, nearest first by route length from where she is
    let picked = 0;
    const left = torches.slice();
    while (left.length) {
      const here = await where(page), hc = [Math.floor(here.sx / 48), Math.floor(here.sy / 48)];
      left.sort((a, b) => Math.hypot(a.x - hc[0], a.y - hc[1]) - Math.hypot(b.x - hc[0], b.y - hc[1]));
      const t = left.shift();
      await page.evaluate(() => { window.__A1SFX = []; document.querySelectorAll('.qok-a1mech-toast').forEach(e => e.remove()); });
      const R0 = (await st(page)).misty.want;
      // grow -8, not -6: the pilot calls it "arrived" within 5 px of its last waypoint, so with a goal box of
      // +-18 px she could stop up to 23 px from the cell's centre, and the game picks a torch up at <= 22 px
      // (a1-light.js mistyFrame). That 1 px gap failed f2 torch 8 once on 17 Dec (covered:false on arrival,
      // picked up on the next walk: two treasure_open on torch 9). +-16 px keeps her at most 21 px away.
      const r = await go(page, { cell: [t.x, t.y], grow: -8 }, { maxMs: 120000 });
      await page.waitForTimeout(300);
      const toast = await page.evaluate(() => { const e = document.querySelector('.qok-a1mech-toast'); return e ? e.textContent : null; });
      const sfx = await page.evaluate(() => window.__A1SFX.slice());
      if (f === 1 && picked === 0) await shot(page, 'misty', `f${f}-picked-first`);
      await page.waitForTimeout(1500);
      s = await st(page); picked++;
      const want = rf(picked, torches.length);
      const tr = s.misty.torches.find(q => q.x === t.x && q.y === t.y);
      rec(`misty f${f}: torch ${picked} (${t.x},${t.y}) picked up by walking over it, light ${R0} -> ${want}`,
        r.ok && tr && tr.picked && tr.covered && s.misty.picked === picked && s.misty.want === want && Math.abs(s.R - want) < 0.1 && want > R0 && !!toast && sfx.includes('treasure_open'),
        { walk: r.why, R: +s.R.toFixed(2), toast, sfx, covered: tr && tr.covered });
    }
    const capv = await page.evaluate((tot) => [tot, tot + 1, 20].map(n => window.__A1LIGHT__.radiusFor(n, tot)), torches.length);
    const flags = await page.evaluate(() => Object.keys(window.__GAME_STATE__.player.state.storyFlags).filter(k => k.startsWith('a1mech.torch.')));
    rec(`misty f${f}: the last torch lights most of the floor (110) and the torches stay picked (story flags)`, capv.every(v => v === 110) && s.R === rf(torches.length, torches.length) && flags.filter(k => k.includes(`.f${f}.`)).length === torches.length, { radiusFor_8_9_10_20: capv, R: s.R, flags: flags.length });
    if (f === 1) await shot(page, 'misty', `f${f}-three-torches`);
    const r = tgt.kind === 'stairsDown' ? await go(page, { centre: [tgt.x, tgt.y] }, { hold: 900, maxMs: 150000 }) : await go(page, { beside: [tgt.x, tgt.y], reach: 16 }, { maxMs: 150000 });
    await page.waitForTimeout(1500); const p = await L.pos(page);
    rec(`misty f${f}: finishable, she walks to the ${tgt.kind}`, tgt.kind === 'stairsDown' ? (p.floor === f + 1) : (r.ok && (r.why === 'arrived' || r.why === 'scene' || r.why === 'message')), { walk: r.why, now: [p.map, p.floor, p.x, p.y] });
    if (tgt.kind === 'stairsDown' && p.floor === f + 1) {                 // Chris 10 Dec: a new floor resets the darkness
      await page.waitForTimeout(2500); const s2 = await st(page);
      rec(`misty f${f + 1}: arriving from f${f} with every torch lit, the new floor starts pitch black again`, !!s2 && !!s2.misty && s2.misty.picked === 0 && s2.misty.want === 8 && Math.abs(s2.R - 8) < 0.1, s2 && s2.misty ? { picked: s2.misty.picked, want: s2.misty.want, R: s2.R } : s2);
      if (f === 1) await shot(page, 'misty', 'f2-arrive-dark');
    }
  }
  // finishable without a single torch: start-of-floor light, straight to the stairs (f2: on f1 the
  // mouth's only way on runs over a torch, so every visit picks that one up)
  {
    const ready = await boot(page, 'mistyGrotto', 2, on); const fl = floors['mistyGrotto-f2'], tgt = fl.assets.find(a => a.kind === 'stairsDown');
    const avoid = torchesOf(fl).map(a => a.x + ',' + a.y);   // the stairs torch (EXTRA) is on the only way out, like f1's mouth torch
    const r = await go(page, { centre: [tgt.x, tgt.y] }, { hold: 900, maxMs: 150000, avoid });
    await page.waitForTimeout(1500); const p = await L.pos(page);
    const fl3 = await page.evaluate(() => Object.keys(window.__GAME_STATE__.player.state.storyFlags).filter(k => k.startsWith('a1mech.torch.')).length);
    rec('misty f2: finishable with only the stairs torch (18), none of the far ones', ready && p.floor === 3 && fl3 <= 1, { walk: r.why, floor: p.floor, torchesPicked: fl3 });
  }
  // kill switch: no torches, today's light, walking over a torch does nothing
  await boot(page, 'mistyGrotto', 1, { 'qok-a1mech-misty': '0' });
  const t = OLD ? floors['mistyGrotto-f1'].assets.find(a => a.kind === 'torch' && a.x === 39) : torchesOf(floors['mistyGrotto-f1'])[0];
  await go(page, { cell: [t.x, t.y], grow: -8 }, { maxMs: 60000 }); await page.waitForTimeout(1200);
  const s = await st(page), g = await glowsVisible(page);
  const fl2 = await page.evaluate(() => Object.keys(window.__GAME_STATE__.player.state.storyFlags).filter(k => k.startsWith('a1mech.')).length);
  rec('misty: switch off (qok-a1mech-misty=0) = no torches, today\'s light', !!s && !s.misty && s.R === null && g === 0 && fl2 === 0, { misty: s && s.misty, R: s && s.R, glowsVisible: g, flags: fl2 });
  await shot(page, 'misty', 'f1-switch-off-on-torch');
}

(async () => {
  const { browser, page, errors } = await L.launch();
  try {
    if (ONLY === 'all' || ONLY === 'woods') await woods(page);
    if (ONLY === 'all' || ONLY === 'misty') await misty(page);
  } catch (e) { rec('probe ran to the end', false, e.stack || String(e)); }
  const pe = errors.filter(e => e.t === 'pageerror');
  rec('no page errors', pe.length === 0, pe.slice(0, 3));
  fs.writeFileSync(path.join(L.OUT, 'a1-light.json'), JSON.stringify(rows, null, 1));
  await browser.close();
  console.log(`A1-LIGHT ${rows.length - fail}/${rows.length}${fail ? ' FAIL' : ''}`);
  process.exit(fail ? 1 : 0);
})();
