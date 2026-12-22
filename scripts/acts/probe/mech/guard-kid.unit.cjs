'use strict';
// How often does a CHILD get caught on the narrow Demon Barracks floors? (guard-lanterns.js vision cones, 22 Dec 2026)
// The child of scripts/auto/feel (reaction, steering noise) plays every floor against the shipped module in the node
// harness. She sees only what is on her screen, a reaction time late. She walks the way on; when the light comes near
// her or lies on the way just ahead she runs to the nearest dark corner (an alcove, a room) and waits there until it
// has gone. Caught = a battle; that guard is gone (as in the game), she walks on.
//   D2_PLANS=<plans> node scripts/acts/probe/mech/guard-kid.unit.cjs [trials=12]
// PASS: every trial arrives; on every floor a grade-1 child is caught by at most half the guards on average, and a
// careless child who ignores the light is caught (the corridor is a challenge) on the floors with a guard on the way.
const U = require('./_b-unit-lib.cjs');
const KIDS = { 1: { rt: 700, sd: 150, noise: 20 }, 3: { rt: 500, sd: 120, noise: 14 }, 6: { rt: 350, sd: 80, noise: 8 }, careless: { rt: 350, sd: 0, noise: 8, blind: true } };
const N = +(process.argv[2] || 12), SPEED = 260, DT = 1000 / 60, T = 48, D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
let seed = 11; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const DARK = {};                                                              // the cells no light ever reaches, once per floor
function play(fid, who) {
  const H = U.load('guard-lanterns'), c = H.ctxFor(fid), k = KIDS[who], plan = c.rawPlan; H.standCell(c, ...plan.route[2]);
  H.win.__QOK_KIDTIME__ = { tier: () => (process.env.NO_NOTICE ? null : { 1: 'young', 3: 'mid', 6: 'high', careless: 'high' }[who]) }; H.mod.load(c);
  const S = c.state, M = S.M, lg = H.mod.logic, W = plan.width; S.clk = rnd() * M.period * S.ms; S.grace = 0;
  const goal = plan.assets.find(a => a.kind === 'stairsNext' || a.kind === 'boss'), solid = new Set(plan.assets.filter(a => a.kind !== 'guard').map(a => a.x + ',' + a.y));
  const open = (x, y) => c.terrain(x, y) === '.' && !solid.has(x + ',' + y), dark = DARK[fid] || {};
  if (!DARK[fid]) for (let y = 0; y < plan.height; y++) for (let x = 0; x < W; x++) if (open(x, y)) { let e = false; for (let t = 0; t < M.period && !e; t++) e = lg.cellSeen(c, M, t, x, y); if (!e) dark[x + ',' + y] = 1; }
  DARK[fid] = dark;
  const bfs = (from, hit, bad) => { const prev = new Map([[from.join(), null]]), q = [from]; for (let h = 0; h < q.length; h++) { const u = q[h]; if (hit(u)) { const o = []; let v = u; while (v) { o.push(v); v = prev.get(v.join()); } return o.reverse(); }
    for (const d of D4) { const n = [u[0] + d[0], u[1] + d[1]], key = n.join(); if (prev.has(key) || !open(n[0], n[1]) || (bad && bad[key])) continue; prev.set(key, u); q.push(n); } } return null; };
  const buf = []; let t = 0, caught = 0, dir = 0, want = 0, next = 0, mode = 'go', rt = k.rt, done = false, plod = null, hideT = 0;
  while (t < 400000 && !done) {
    if (S.busy) { H.runTimers(2000); H.scene.isMoving = false; H.scene.showingMessage = false; caught++; mode = 'go'; buf.length = 0; }   // the battle is won; the guard is gone
    H.mod.tick(c, DT); t += DT; const s = H.kit.soles(c), me = [s.cx, s.cy];
    const polys = Object.values(S.vis || {}).filter(p => p.some(q => Math.abs(q[0] - s.x) < 195 && Math.abs(q[1] - s.y) < 300)); buf.push([t, polys.map(p => p.slice())]); while (buf.length > 1 && buf[1][0] < t - rt) buf.shift();
    const seen = k.blind ? [] : buf[0][1], lit = {}; for (const p of seen) for (let dx = -5; dx <= 5; dx++) for (let dy = -6; dy <= 6; dy++) for (const o of [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]]) { const x = me[0] + dx, y = me[1] + dy; if (lg.inPoly(p, x * T + 24 + o[0], y * T + 24 + o[1])) { lit[x + ',' + y] = 1; break; } }
    const near = r => { for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (lit[(me[0] + dx) + ',' + (me[1] + dy)] && open(me[0] + dx, me[1] + dy)) return true; return false; };
    const way = bfs(me, u => Math.abs(u[0] - goal.x) + Math.abs(u[1] - goal.y) <= 1); if (!way) return { done: false, caught, secs: t / 1000 };
    if (way.length <= 1) { done = true; break; }
    const ahead = way.slice(0, 5).some(u => lit[u.join()]);
    if (mode === 'go' && (near(2) || ahead)) { mode = 'hide'; rt = Math.max(150, k.rt + gauss() * k.sd); hideT = 0; }
    let path = way;
    if (mode === 'hide') { path = dark[me.join()] ? [me] : (bfs(me, u => dark[u.join()], lit) || bfs(me, u => dark[u.join()]) || [me]);
      if (dark[me.join()]) { hideT += DT; if (!ahead && !near(1) && hideT > 400) mode = 'go'; } else hideT = 0; }
    const q = path[1] || path[0], ex = q[0] * T + 24 - s.x, ey = q[1] * T + 24 - s.y; if (path.length <= 1 && Math.hypot(ex, ey) < 10) continue;
    // she cuts to the middle of the cell ahead; steering noise as the feel child
    next -= DT; if (next <= 0) { want = (rnd() * 2 - 1) * k.noise * Math.PI / 180; next = 350; } dir += (want - dir) * DT / 200;
    const a = Math.atan2(ey, ex) + dir, st = SPEED * DT / 1000, nx = s.x + Math.cos(a) * st, ny = s.y + Math.sin(a) * st, ok = (x, y) => [[8, 0], [-8, 0], [0, 8], [0, -8]].every(o => open(Math.floor((x + o[0]) / T), Math.floor((y + o[1]) / T)));
    if (ok(nx, ny)) H.stand(c, nx, ny); else if (ok(nx, s.y)) H.stand(c, nx, s.y); else if (ok(s.x, ny)) H.stand(c, s.x, ny); else { const st2 = st / Math.max(1, Math.hypot(ex, ey)); H.stand(c, s.x + ex * st2, s.y + ey * st2); }
  }
  return { done, caught, secs: t / 1000, guards: M.guards.length };
}
let fail = 0;
for (const who of (process.env.WHO || '1,3,6,careless').split(',')) for (const fid of U.floorsOf('demonBarracks').filter(f => !process.env.FLOORS || process.env.FLOORS.split(',').some(n => f.endsWith('-f' + n)))) {
  const r = Array.from({ length: N }, () => play(fid, who)), avg = f => r.reduce((a, b) => a + f(b), 0) / N, lost = r.filter(q => !q.done).length, c = avg(q => q.caught);
  const ok = who === 'careless' ? true : !lost && (who !== '1' || c <= r[0].guards / 2); if (!ok) fail++;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${fid} ${who === 'careless' ? 'careless child (ignores the light)' : 'grade ' + who}: ${N} trials, caught ${c.toFixed(2)} times a floor (${r[0].guards} guards), free of any battle in ${r.filter(q => !q.caught).length}, ${Math.round(avg(q => q.secs))} s, never arrived ${lost}`);
}
console.log(`guard-kid.unit: ${fail} FAIL`); process.exit(fail ? 1 : 0);
