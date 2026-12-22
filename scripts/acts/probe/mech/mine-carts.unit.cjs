'use strict';
// Rules of the mine carts against the four Iron Mine plans (no browser). Plays each plan's own
// solver line ("lever J", "ride cart 1 to N", ...) and checks where every ride ends.
//   node scripts/acts/probe/mech/mine-carts.unit.cjs
const F = require('./_fake.cjs');
for (let f = 1; f <= 4; f++) {
  const w = F.world('ironMine', f, 'mine-carts'), N = w.ctx.state.N, plan = w.plan, net = plan.mechanic.network;
  F.check(`f${f}: every stop, junction and cart of the plan is found on the rails`,
    net.stops.every(s => N.stops[s]) && Object.keys(net.junctions).every(j => N.junc[j] && N.junc[j].stem >= 0 && N.junc[j].branches.every(b => N.junc[j].arm[b] !== undefined)) && N.carts.length === net.carts.length,
    { stops: Object.keys(N.stops), junc: Object.values(N.junc).map(j => [j.name, j.x, j.y, j.stem, j.arm]) });
  // start somewhere standable beside cart 1
  const c0 = w.ctx.state.carts[0];
  const beside = (c) => { for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x = c.x + dx, y = c.y + dy; if (w.free((x + .5) * 48, (y + .5) * 48) && plan.rows[y][x] === '.') return [x, y]; } return null; };
  let b = beside(c0); w.setSoles((b[0] + .5) * 48, (b[1] + .5) * 48);
  let ok = true, log = [];
  for (const stepTxt of plan.tests.solver.plan) {
    let m;
    if ((m = /^lever (\w+)$/.exec(stepTxt))) { const L = N.junc[m[1]].lever; const v = w.use(L.x, L.y); log.push([stepTxt, v]); if (v !== 'Pull lever') { ok = false; break; } }
    else if ((m = /^ride cart (\d+) to (\w+)$/.exec(stepTxt))) { const c = w.ctx.state.carts[+m[1] - 1]; const v = w.use(c.x, c.y); let n = 0; while (w.ctx.state.ride && n++ < 4000) w.frame(null, 16);
      const [sx, sy] = w.soles(); log.push([stepTxt, v, c.at, n, [Math.floor(sx / 48), Math.floor(sy / 48)]]);
      if (v !== 'Ride cart' || c.at !== m[2] || !w.free(sx, sy)) { ok = false; break; } }
  }
  F.check(`f${f}: the plan's own solution plays (${plan.tests.solver.plan.join(', ')})`, ok, log);
  // after the solution the exit must be walkable from where she stands
  const goal = plan.assets.find(a => a.kind === 'stairsNext' || a.kind === 'boss');
  const near = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => [goal.x + dx, goal.y + dy]).find(([x, y]) => w.free((x + .5) * 48, (y + .5) * 48));
  F.check(`f${f}: then the ${goal.kind} is reached on foot`, near && w.walkTo(near[0], near[1]) === true, near);
  // persistence: reload the module from the flags only
  const before = w.ctx.state.carts.map(c => c.at), sw = Object.keys(N.junc).map(j => !!w.flags[w.ctx.flagKey('sw.' + j)]);
  w.reload();
  F.check(`f${f}: carts and switches come back from the flags`, JSON.stringify(w.ctx.state.carts.map(c => c.at)) === JSON.stringify(before) && Object.keys(N.junc).every((j, i) => !!w.flags[w.ctx.flagKey('sw.' + j)] === sw[i]), { before, flags: Object.keys(w.flags) });
  // a save made mid-ride: she is put down at the destination
  const c = w.ctx.state.carts[w.ctx.state.carts.length - 1]; w.use(c.x, c.y); for (let i = 0; i < 10; i++) w.frame(null, 16);
  const mid = !!w.ctx.state.ride; w.reload(); w.frame(null, 16); const [sx, sy] = w.soles(), c2 = w.ctx.state.carts[w.ctx.state.carts.length - 1];
  F.check(`f${f}: a save made mid-ride resumes beside the cart at its destination`, mid && Math.abs(Math.floor(sx / 48) - c2.x) + Math.abs(Math.floor(sy / 48) - c2.y) === 1 && w.free(sx, sy), { cart: [c2.at, c2.x, c2.y], soles: [sx, sy] });
}
// Coming back to a floor she left without its stairs (a lost battle, the crystal): from both arrivals, for EVERY place the
// carts can stand and every switch setting, every way off the floor can be reached once the module has had its look.
for (let f = 1; f <= 4; f++) {
  const w0 = F.world('ironMine', f, 'mine-carts'), D = w0.mod._debug || w0.ctx.mod._debug, P = w0.plan, names = Object.keys(w0.ctx.state.N.stops), J = Object.keys(w0.ctx.state.N.junc), nc = w0.ctx.state.carts.length;
  const lines = P.mechanic.network.carts.map(c => { const adj = {}; for (const [a, b] of P.mechanic.network.track) { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); } const seen = new Set([c.start]), q = [c.start]; while (q.length) for (const n of adj[q.pop()] || []) if (!seen.has(n)) { seen.add(n); q.push(n); } return names.filter(n => seen.has(n)); });
  let cfg = [[]]; for (const l of lines) cfg = cfg.flatMap(c => l.map(s => [...c, s]));
  const ways = P.assets.filter(a => /^(stairsPrev|stairsNext|mouth)$/.test(a.kind) && !a.extra); let n = 0, stranded = 0, left = [];
  for (const a of ways) for (const c of cfg) for (let m = 0; m < 1 << J.length; m++) { const w = F.world('ironMine', f, 'mine-carts');
    c.forEach((s, i) => { w.flags[w.ctx.flagKey(`cart${w.ctx.state.carts[i].id}.at.${s}`)] = true; }); J.forEach((j, i) => { if (m >> i & 1) w.flags[w.ctx.flagKey('sw.' + j)] = true; });
    const near = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => [a.x + dx, a.y + dy]).find(([x, y]) => P.rows[y] && P.rows[y][x] === '.' && w.free((x + .5) * 48, (y + .5) * 48)); if (!near) continue;
    w.reload(); w.setSoles((near[0] + .5) * 48, (near[1] + .5) * 48); const S = () => w.ctx.state, R = D.walkRegions(w.ctx), want = D.ways(w.ctx, R), r0 = D.regionAt(R, near[0], near[1]);
    const sw = () => Object.fromEntries(J.map(j => [j, !!w.flags[w.ctx.flagKey('sw.' + j)]])), all = () => D.allReachable(w.ctx, S().N, R, want, r0, S().carts.map(q => q.at), sw());
    n++; const was = all(); for (let i = 0; i < 40; i++) w.frame(null, 16); if (!was) stranded++; if (!all() || was === !!S().unstranded) left.push([a.kind, c, m, was, !!S().unstranded]); }
  F.check(`f${f}: walking in again never strands her (${n} arrivals tried, ${stranded} would have been stranded without the carts rolling back)`, n > 0 && left.length === 0, left.slice(0, 4));
}
F.done('mine-carts.unit');
