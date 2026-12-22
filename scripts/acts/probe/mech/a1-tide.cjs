'use strict';
// Coastal Reef tide (public/acts-dungeons/modules/a1-tide.js + a1-tide-zones.js, dq-tiles.js blocks "A1MECH tide").
// Owner ruling 3 Nov: water is never walkable; the rising tide blocks the way and nudges her back to dry sand.
// A seeded save on each reef floor (continued from the title), quiz grade 1 (the kid timing), the real stick.
//   per floor: the water floods and dries on the period; a flooded spot refuses walking (the mover's own a1mFree);
//              the rising water nudges her back to dry sand with no HP lost; each gated chest is cut off at high
//              tide and reached at low tide by the robot at child speed (half stick, 188 px/s, after a 1 s
//              reaction); the floor is finishable to its stairs / boss without ever setting foot on tidal sand.
//   switch:    localStorage qok-a1mech-tide = '0' -> no water drawn, nothing refused.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5612/ PROBE_OUT=<dir> node scripts/acts/probe/mech/a1-tide.cjs [1|2|3]
// A1MECH_FORCE_OFF=1 sets the kill switch on the "on" runs too: every mechanic check must then FAIL.
// Screenshots: PROBE_SHOTS (default /mnt/project-files/edu-rpg/a1mech/) reef/NN-tag.png
const fs = require('fs'), path = require('path');
const L = require('../lib.cjs');
const ROOT = path.resolve(__dirname, '../../../..');
const PILOT = fs.readFileSync(path.join(__dirname, '_a-pilot.js'), 'utf8');
// A1D2 (11 Dec): by default the acts-dungeons floors (manifest, zones baked by tide_bake.py --d2, keys '<floor>#d2');
// A1D2=0: the old baked floors with localStorage qok-a1d2='0' (today's game).
const OLD = process.env.A1D2 === '0', ZS = OLD ? '' : '#d2', A1D2LS = OLD ? { 'qok-a1d2': '0' } : {};
const floors = OLD ? JSON.parse(fs.readFileSync(path.join(ROOT, 'public/act1-dungeon-floors.json'), 'utf8')).floors
  : JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-dungeons/manifest.json'), 'utf8')).floors;
if (!OLD) for (const k of Object.keys(floors)) floors[k + ZS] = floors[k];
const SHOTS = process.env.PROBE_SHOTS || '/mnt/project-files/edu-rpg/a1mech/';
const FORCE_OFF = process.env.A1MECH_FORCE_OFF === '1';
const ONLY = process.argv[2] ? [+process.argv[2]] : [1, 2, 3];
const CHILD = 188;                                     // px/s: 260 * (0.45 + 0.55 * 0.5), the stick at half deflection
const PERIOD = { 1: 14, 2: 14, 3: 12, 4: 12, 5: 10, 6: 10 }[process.env.KID_GRADE || 1];   // seconds of one tide by grade (a1-tide.js, its header)
const rows = []; let fail = 0, nShot = 0;
const rec = (name, ok, note) => { if (!ok) fail++; rows.push({ name, ok, note });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note !== undefined ? ' -- ' + (typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 420) : ''}`); };

function spot(key) {
  const fl = floors[key], a = fl.assets.find(x => x.kind === 'mouth') || fl.assets.find(x => x.kind === 'stairsUp');
  const ld = !OLD && fl.land && (fl.land.mouth || fl.land.fromPrev); if (ld) return [ld.x, ld.y];   // a new floor's own baked landing
  for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2], [0, -2]]) {
    const x = a.x + dx, y = a.y + dy; if (fl.rows[y] && fl.rows[y][x] === '.' && !fl.assets.some(b => b.x === x && b.y === y)) return [x, y]; }
  throw new Error('no spot ' + key);
}
async function boot(page, floor, ls, at) {
  const [x, y] = at || spot(`coastalReef-f${floor}`);
  await L.bootSave(page, L.save({ mapId: 'coastalReef', floor, x, y }), { extra: { ...A1D2LS, ...(ls || {}) }, settle: 2500 });
  await page.evaluate(PILOT);
  await page.evaluate(grade => { const D = window.__QOK_DNG2__, H = window.__A1MECH_HOST__, w = () => window.__PHASER_GAME__.scene.getScene('WorldMapScene');
    const f0 = D.free, d0 = D.footDy; D.free = (x, y) => D.ctx() ? f0(x, y) : H.free(w(), x, y); D.footDy = () => D.ctx() ? d0() : H.footDy(w());
    window.__GAME_STATE__.player.state.quizDifficulty = grade;   // the kid timing of that grade
    window.__A1_DNG_SPEED__ = undefined; }, String(process.env.KID_GRADE || 1));
  await page.waitForFunction(() => window.__A1MECH_HOST__ && window.__A1MECH_HOST__.ready(window.__PHASER_GAME__.scene.getScene('WorldMapScene')), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600); await L.noEncounters(page);
  return page.evaluate(() => !!window.__QOK_A1TIDE__);
}
const T = (page, fn, arg) => page.evaluate(fn, arg);
async function shot(page, tag) { const d = path.join(SHOTS, 'reef') + '/'; fs.mkdirSync(d, { recursive: true }); nShot++;
  const f = d + String(nShot).padStart(2, '0') + '-' + tag + '.png'; await page.screenshot({ path: f }).catch(() => {}); return f; }
const go = (page, goal, opts = {}) => page.evaluate(([g, o]) => {
  if (o.avoidTide) { const A = window.__QOK_A1TIDE__, k = o.avoidTide, zs = A.zonesFor(k), fd = window.__A.fdy();
    o.avoidFn = (x, y) => zs.some((z, i) => A.fieldAt(k, i, x, y + fd) < z.hi + 8); }
  return window.__A.go(g, o); }, [goal, opts]);
// The in-page helpers this probe adds: times of the cycle, a test spot per zone, free() at a frozen tide.
const HELP = () => {
  const A = window.__QOK_A1TIDE__, H = window.__A1MECH_HOST__, w = () => window.__PHASER_GAME__.scene.getScene('WorldMapScene');
  const tm = () => A.state().timing, tLow = () => tm().low * 0.5, tHigh = () => { const t = tm(); return t.low + t.rise + t.high * 0.5; }, tRise = () => tm().low;
  const at = (t, fn) => { A.freeze(true); A.setT(t); try { return fn(); } finally {} };
  const freeSole = (sx, sy) => H.free(w(), sx, sy - H.footDy(w()));
  // a sole spot in zone i that is tidal sand: dry and walkable at low tide, under water at high tide
  function testSpot(key, i, lo, hi) { const z = A.zonesFor(key)[i]; let best = null;
    for (let by = 0; by < z.h; by++) for (let bx = 0; bx < z.w; bx++) { const sx = (z.x0 + bx) * z.G + 4, sy = (z.y0 + by) * z.G + 4, f = A.fieldAt(key, i, sx, sy);
      if (f < lo || f > hi) continue;
      if (!at(tLow(), () => freeSole(sx, sy))) continue;
      // keep away from rock so the nudge, not the wall, is what moves her
      if (![[-20, 0], [20, 0], [0, -20], [0, 20]].every(([dx, dy]) => at(tLow(), () => freeSole(sx + dx, sy + dy)))) continue;
      const score = -Math.abs(f - (lo + hi) / 2); if (!best || score > best.score) best = { sx, sy, f, score }; }
    return best; }
  // an always-dry standing spot near a cell (outside every zone's high water) on the floor's main side: at high tide
  // she can walk from it back to the way in. (A spot in the dead-end pocket behind the water does not count.)
  function drySpotNear(key, cx, cy, home) { const zs = A.zonesFor(key), cand = [];
    for (let y = cy * 48 - 720; y < cy * 48 + 720; y += 12) for (let x = cx * 48 - 720; x < cx * 48 + 720; x += 12) {
      if (zs.some((z, i) => A.fieldAt(key, i, x, y) < z.hi + 24)) continue;
      if (!at(tHigh(), () => freeSole(x, y))) continue;
      if (![[-16, 0], [16, 0], [0, -16], [0, 16]].every(([dx, dy]) => freeSole(x + dx, y + dy))) continue;
      cand.push({ sx: x, sy: y, d: Math.hypot(x - cx * 48 - 24, y - cy * 48 - 24) }); }
    cand.sort((a, b) => a.d - b.d);
    const sc = w(), hx = sc.hero.x, hy = sc.hero.y;
    // A1FIX (22 Dec): a child waits for the tide at the water's edge on the chest's side, not in the next room: of the
    // first spots (nearest first, 60 px apart) that pass the home check, the one with the shortest low-tide walk wins.
    const good = [], len = r => r ? r.reduce((s, p, i) => i ? s + Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0, 0) : Infinity;
    try { for (let k = 0, tried = 0; k < cand.length && tried < 60 && good.length < 8; k++) { const c = cand[k];
      if (k && cand.slice(0, k).some(o => Math.hypot(o.sx - c.sx, o.sy - c.sy) < 60 && (o.bad || o.good))) { c.bad = true; continue; }
      tried++; place(c.sx, c.sy); A.setT(tHigh());
      if (!window.__A.plan({ soles: home, r: 48 })) { c.bad = true; continue; }
      c.good = true; A.setT(tLow()); c.low = len(window.__A.plan({ beside: [cx, cy], reach: 12 })); good.push(c); } }
    finally { sc.hero.x = hx; sc.hero.y = hy; }
    good.sort((a, b) => a.low - b.low);
    return good[0] || null; }
  function place(sx, sy) { const sc = w(); sc.hero.x = sx; sc.hero.y = sy - H.footDy(sc); }
  window.__TH = { tLow, tHigh, tRise, at, freeSole, testSpot, drySpotNear, place, sole: () => { const sc = w(); return [sc.hero.x, sc.hero.y + H.footDy(sc)]; } };
};

async function floorRun(page, f) {
  const key = `coastalReef-f${f}${ZS}`, fl = floors[key], ls = FORCE_OFF ? { 'qok-a1mech-tide': '0' } : {};
  const tgt = fl.assets.find(a => a.kind === 'stairsDown') || fl.assets.find(a => a.kind === 'boss');
  const ok = await boot(page, f, ls); await T(page, HELP);
  await page.waitForFunction(() => window.__QOK_A1TIDE__.state().views > 0, null, { timeout: 8000 }).catch(() => {});
  const zs = await T(page, k => window.__QOK_A1TIDE__.zonesFor(k), key);
  const st0 = await T(page, () => window.__QOK_A1TIDE__.state());
  rec(`f${f}: tide zones load and draw (grade ${process.env.KID_GRADE || 1} timing: ${PERIOD} s)`, ok && st0.views === zs.length && zs.length > 0 && st0.period === PERIOD,
    { zones: zs.map(z => ({ lo: z.lo, hi: z.hi, gate: z.gate, chests: z.chests })), views: st0.views, period: st0.period, timing: st0.timing });
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i], spotT = await T(page, ([k, i, lo, hi]) => window.__TH.testSpot(k, i, lo, hi), [key, i, Math.max(z.lo + 16, z.gate === null ? z.lo + 16 : z.gate - 10), z.hi - 24]);
    if (!spotT) { rec(`f${f} zone ${i}: a tidal-sand test spot exists`, false); continue; }
    // floods and dries on the period: real clock, one whole cycle sampled every 100 ms
    const tr = await T(page, async ([s, p]) => { const A = window.__QOK_A1TIDE__, TH = window.__TH; A.freeze(false); A.setT(0); const out = []; const t0 = performance.now();
      while (performance.now() - t0 < (p + 1.5) * 1000) { const st = A.state(); out.push([(performance.now() - t0) / 1000, st.phase, TH.freeSole(s.sx, s.sy) ? 1 : 0]); await new Promise(r => setTimeout(r, 100)); }
      return out; }, [spotT, st0.period]);
    const lowStarts = []; for (let k = 1; k < tr.length; k++) if (tr[k][1] === 'low' && tr[k - 1][1] !== 'low') lowStarts.push(tr[k][0]);
    const dryRun = tr.filter(r => r[2]).length, wetRun = tr.filter(r => !r[2]).length;
    const firstWet = tr.find(r => !r[2]), backDry = firstWet && tr.find(r => r[0] > firstWet[0] && r[2]);
    rec(`f${f} zone ${i}: the tidal sand floods and dries on the ${st0.period} s period (walk test: free at low, refused when flooded)`,
      tr[0][2] === 1 && wetRun >= 5 && !!backDry && lowStarts.length === 1 && Math.abs(lowStarts[0] - st0.period) < 0.35,
      { spot: [spotT.sx, spotT.sy, +spotT.f.toFixed(1)], dryAtStart: tr[0][2], floodedAt: firstWet && +firstWet[0].toFixed(1), dryAgainAt: backDry && +backDry[0].toFixed(1), nextLowAt: lowStarts.map(v => +v.toFixed(2)), samplesDry: dryRun, samplesWet: wetRun });
    // the nudge: she stands on that sand at low tide, the water comes in, she is carried to dry sand, no HP lost
    await T(page, s => { const A = window.__QOK_A1TIDE__, TH = window.__TH; A.freeze(true); A.setT(TH.tLow()); TH.place(s.sx, s.sy); window.__A1T_HP = window.__GAME_STATE__.player.state.hp; }, spotT);
    await page.waitForTimeout(300);
    if (f === 1 && i === 0) await shot(page, `f${f}-low-tide-on-the-sand`);
    const nd = await T(page, async () => { const A = window.__QOK_A1TIDE__, TH = window.__TH; const n0 = A.state().nudges; A.setT(TH.tRise()); A.freeze(false);
      const out = { path: [], shotAt: null }; const t0 = performance.now(); let shotDone = false;
      while (performance.now() - t0 < 6000) { const s = A.state(), so = TH.sole(); out.path.push([+(performance.now() - t0).toFixed(0), s.phase, s.nudging ? 1 : 0, +so[0].toFixed(1), +so[1].toFixed(1)]);
        if (s.phase === 'high' && !s.nudging && s.nudges > n0) break;
        if (s.nudging && !shotDone && performance.now() - t0 > 900) { shotDone = true; A.freeze(true); out.shotAt = s.phase; break; }
        await new Promise(r => requestAnimationFrame(r)); }
      out.n = A.state().nudges - n0; return out; });
    if (nd.shotAt) { if (f === 1 || f === 2) await shot(page, `f${f}-z${i}-rising-water-nudges-her`); await T(page, () => window.__QOK_A1TIDE__.freeze(false)); }
    const after = await T(page, async () => { const A = window.__QOK_A1TIDE__, TH = window.__TH; const t0 = performance.now();
      const tr = []; let last = '';
      while (performance.now() - t0 < 6000) { const s = A.state(); const so0 = TH.sole(), e = [Math.round(so0[0]), Math.round(so0[1]), s.nudging ? 1 : 0, s.phase[0]].join(); if (e !== last && tr.length < 60) { tr.push(e); last = e; }
        if (s.phase === 'high' && !s.nudging) break; await new Promise(r => requestAnimationFrame(r)); }
      window.__A1T_TR = tr;
      await new Promise(r => setTimeout(r, 400)); A.freeze(true);
      const so = TH.sole(), s = A.state(), k = s.key;
      const wetNow = s.zones.some((z, i) => A.fieldAt(k, i, so[0], so[1]) < z.level);
      return { tr: window.__A1T_TR, so, phase: s.phase, nudges: s.nudges, wetNow, free: TH.freeSole(so[0], so[1]), hp: window.__GAME_STATE__.player.state.hp, hp0: window.__A1T_HP }; });
    const moved = Math.hypot(after.so[0] - spotT.sx, after.so[1] - spotT.sy);
    rec(`f${f} zone ${i}: the rising water nudges her back to dry sand, smoothly, no HP lost`,
      nd.n > 0 && after.phase === 'high' && !after.wetNow && after.free && after.hp === after.hp0 && moved > 8 && moved < 260,
      { nudgeStarts: nd.n, movedPx: +moved.toFixed(1), from: [spotT.sx, spotT.sy], to: after.so.map(v => +v.toFixed(0)), path: nd.path.filter((p, j, a) => j === 0 || p[2] || p[3] !== a[j - 1][3] || p[4] !== a[j - 1][4]).slice(0, 16), shotAt: nd.shotAt, tr: process.env.A1T_TRACE ? after.tr : undefined, standsDry: !after.wetNow, walkable: after.free, hp: [after.hp0, after.hp] });
    if (f === 3 && i === 0) await shot(page, `f${f}-high-tide`);
    // gated chests: cut off at high tide, reached at low tide at child speed, opened
    for (const c of z.chests) {
      const home = spot(key), dry = await T(page, ([k, c, h]) => window.__TH.drySpotNear(k, c[0], c[1], h), [key, c, [home[0] * 48 + 24, home[1] * 48 + 24]]);
      if (!dry) { rec(`f${f} chest (${c}): a dry spot near it`, false); continue; }
      const plans = await T(page, ([d, c]) => { const A = window.__QOK_A1TIDE__, TH = window.__TH, P = window.__A; TH.place(d.sx, d.sy);
        A.setT(TH.tHigh()); const hi = P.plan({ beside: c, reach: 12 }); A.setT(TH.tLow()); const lo = P.plan({ beside: c, reach: 12 });
        const len = lo ? lo.reduce((s, p, i) => i ? s + Math.hypot(p[0] - lo[i - 1][0], p[1] - lo[i - 1][1]) : 0, 0) : null; return { high: !!hi, low: !!lo, len }; }, [dry, c]);
      rec(`f${f} chest (${c}): cut off by the water at high tide, a dry way at low tide`, !plans.high && plans.low, { from: [dry.sx, dry.sy], ...plans, lenPx: plans.len && Math.round(plans.len) });
      await T(page, d => { const A = window.__QOK_A1TIDE__, TH = window.__TH; TH.place(d.sx, d.sy); A.freeze(true); A.setT(TH.tHigh()); }, dry);
      await page.waitForTimeout(400); await shot(page, `f${f}-chest-${c[0]}-${c[1]}-cut-off-at-high-tide`);
      // real clock from the moment the water starts to drop away: 1 s to react, then half stick
      const run = await T(page, async ([d, c, child]) => { const A = window.__QOK_A1TIDE__, TH = window.__TH, P = window.__A, t = A.state().timing;
        TH.place(d.sx, d.sy); A.setT(t.low + t.rise + t.high + t.fall - 0.01); A.freeze(false); window.__A1_DNG_SPEED__ = child;
        await new Promise(r => setTimeout(r, 1000)); const t0 = A.state().t;
        const r = await P.go({ beside: c, reach: 12 }, { maxMs: 30000 }); const s = A.state();
        const pr = P.prompt(); return { r, took: +(s.t - t0).toFixed(2), phase: s.phase, w: +s.w.toFixed(2), prompt: pr, low: t.low }; }, [dry, c, CHILD]);
      if (f === 2) await shot(page, `f${f}-chest-${c[0]}-${c[1]}-reached-at-low-tide`);
      const before = await T(page, c => { const P = window.__A; window.__A1_DNG_SPEED__ = undefined; P.clearMsgs();
        return JSON.stringify(window.__GAME_STATE__.player.state.inventory) + window.__GAME_STATE__.player.state.gold + '|' + !!P.prompt(); }, c);
      if (!before.endsWith('|true')) await T(page, c => window.__A.lean(c[0], c[1], 900), c);
      const loc = page.locator('#a1mInteract.a1m-show').first(), pill = await loc.textContent({ timeout: 1500 }).catch(() => null);
      if (pill) await loc.tap({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(600);
      const opened = await T(page, async b => { const P = window.__A, sc = window.__PHASER_GAME__.scene.getScene('WorldMapScene');
        const msg = !!sc.showingMessage, txt = P.msgs().slice(-1)[0]; await P.dismiss();
        return { msg, txt, changed: b.split('|')[0] !== JSON.stringify(window.__GAME_STATE__.player.state.inventory) + window.__GAME_STATE__.player.state.gold }; }, before);
      opened.pill = pill;
      rec(`f${f} chest (${c}): reached at low tide by the robot at child speed (${CHILD} px/s after a 1 s reaction) and opened`,
        run.r.ok && run.r.why === 'arrived' && run.took < run.low && opened.msg, { walk: run.r.why, tookS: run.took, lowHoldS: run.low, tideThen: run.phase, prompt: run.prompt, opened });
    }
  }
  // finishable: from the way in to the stairs (boss), the tide running, never setting foot on tidal sand
  await boot(page, f, ls); await T(page, HELP);
  const r = tgt.kind === 'stairsDown' ? await go(page, { centre: [tgt.x, tgt.y] }, { hold: 900, maxMs: 150000, avoidTide: key })
    : await go(page, { beside: [tgt.x, tgt.y], reach: 16 }, { maxMs: 150000, avoidTide: key });
  await page.waitForTimeout(1500); const p = await L.pos(page);
  rec(`f${f}: finishable, she walks to the ${tgt.kind} without ever needing tidal sand`, tgt.kind === 'stairsDown' ? (p.floor === f + 1) : (r.ok && ['arrived', 'scene', 'message'].includes(r.why)), { walk: r.why, now: [p.map, p.floor, p.x, p.y] });
}

async function killSwitch(page) {
  for (const f of ONLY) {
    const key = `coastalReef-f${f}${ZS}`;
    await boot(page, f, { 'qok-a1mech-tide': '0' }); await T(page, HELP); await page.waitForTimeout(1200);
    const z = (await T(page, k => window.__QOK_A1TIDE__.zonesFor(k), key))[0];
    const s = await T(page, ([k, z]) => { const A = window.__QOK_A1TIDE__, TH = window.__TH;
      const lo = Math.max(z.lo + 16, z.gate === null ? z.lo + 16 : z.gate - 10), hi = z.hi - 24;
      // the same tidal-sand spot as the "on" run, at high tide
      let spot = null; for (let by = 0; by < z.h && !spot; by++) for (let bx = 0; bx < z.w && !spot; bx++) { const sx = (z.x0 + bx) * z.G + 4, sy = (z.y0 + by) * z.G + 4, fv = A.fieldAt(k, 0, sx, sy);
        if (fv >= lo && fv <= hi && TH.at(TH.tLow(), () => TH.freeSole(sx, sy))) spot = [sx, sy]; }
      const freeHigh = spot ? TH.at(TH.tHigh(), () => TH.freeSole(spot[0], spot[1])) : null;
      A.freeze(false); return { st: A.state(), spot, freeHigh }; }, [key, z]);
    await T(page, s => { if (s) window.__TH.place(s[0], s[1]); }, s.spot); await page.waitForTimeout(300);
    if (f === ONLY[0]) await shot(page, `f${f}-switch-off-high-tide-no-water`);
    rec(`f${f}: switch off (qok-a1mech-tide=0) = no tide drawn, tidal sand walkable at high tide`, s.st.off && s.st.views === 0 && s.freeHigh === true, { off: s.st.off, views: s.st.views, spot: s.spot, freeAtHighTide: s.freeHigh });
  }
}

(async () => {
  const { browser, page, errors } = await L.launch();
  try {
    for (const f of ONLY) await floorRun(page, f);
    await killSwitch(page);
  } catch (e) { rec('probe ran to the end', false, e.stack || String(e)); }
  const pe = errors.filter(e => e.t === 'pageerror');
  rec('no page errors', pe.length === 0, pe.slice(0, 3));
  fs.writeFileSync(path.join(L.OUT, 'a1-tide.json'), JSON.stringify(rows, null, 1));
  await browser.close();
  console.log(`A1-TIDE ${rows.length - fail}/${rows.length}${fail ? ' FAIL' : ''}`);
  process.exit(fail ? 1 : 0);
})();
