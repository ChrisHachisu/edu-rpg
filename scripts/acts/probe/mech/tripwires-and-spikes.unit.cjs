'use strict';
// Rules of the trip wires and spike patches against the Bandit Hideout plans (no browser).
//   node scripts/acts/probe/mech/tripwires-and-spikes.unit.cjs
const fs = require('fs'), F = require('./_fake.cjs');
const floors = fs.readdirSync(F.PLANS).filter(n => /^banditHideout-f\d+\.json$/.test(n)).map(n => +n.match(/f(\d+)/)[1]).sort((a, b) => a - b);
const C = (c) => [(c[0] + .5) * 48, (c[1] + .5) * 48];
const DMG = (w) => w.ctx.state.wireDmg || 0;   // HP taken by wires so far (the fake's max HP is 100)
for (const f of floors) {
  const mk = () => F.world('banditHideout', f, 'tripwires-and-spikes');
  let w = mk(); const M = w.plan.mechanic, wires = M.wires || [], patches = M.spikePatches || [], key = n => `d2.banditHideout.f${f}.${n}`;
  const to = (W, x, y, max = 3000) => { for (let i = 0; i < max; i++) { const [sx, sy] = W.soles(), d = Math.hypot(x - sx, y - sy); if (d < 3) return true; const b = W.soles(); W.frame({ x: (x - sx) / d, y: (y - sy) / d, m: 1 }, 16); const a = W.soles(); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01) return false; } return false; };
  const sides = (wr) => { const xs = wr.cells.map(c => c[0]), ys = wr.cells.map(c => c[1]), vert = xs.every(x => x === xs[0]), m = wr.cells[wr.cells.length >> 1];
    return vert ? { a: n => [m[0] - n, m[1]], b: n => [m[0] + n, m[1]] } : { a: n => [m[0], m[1] - n], b: n => [m[0], m[1] + n] }; };
  // 1. cut (Chris 2026-12-07: only at the wire's ENDS; 2026-12-10: only RIGHT AT an end peg, about half a tile along and
  //    across): no prompt one tile off its middle, none one step (a tile) further out across or along from an end peg,
  //    "Cut trip wire" with her soles beside the peg, the cut wire is safe to cross and stays cut
  let okCut = true; const log = []; const D = w.mod._debug;
  const put = (W, p) => { W.setSoles(...p); W.ctx.state.prev = null; };   // set down there (no walk across the wire in between)
  const pegAt = D.pegAt || ((G, j) => j ? G.a1 - 5 : G.a0 + 5);   // the peg sits 5 px in from each end
  const at = (G, j, along, off) => { const a = pegAt(G, j) + (j ? -along : along); return G.vert ? [G.line + off, a] : [a, G.line + off]; };
  for (const wr of wires) { const s = sides(wr), G = D.wireGeom(wr), far = [];
    w.setSoles(...C(s.a(1))); w.idle(400); const mid = w.prompt();
    for (const j of [0, 1]) for (const [al, off] of [[10, 16 + 48], [10, -16 - 48], [10 + 48, 16], [10 + 48, -16], [10, 48], [36, 16]]) { put(w, at(G, j, al, off)); w.idle(50); if (w.prompt()) far.push([j, al, off]); }
    const near = [];
    for (const j of [0, 1]) for (const off of [16, -16, 24]) { put(w, at(G, j, 12, off)); w.idle(50); const p = w.prompt(); if (!p || p.verb !== 'Cut trip wire') near.push([j, off]); }
    put(w, at(G, 1, 12, -18)); w.idle(50); const hitsBefore = w.ctx.state.wireHits || 0, verb = w.tap();
    w.setSoles(...C(s.a(2))); w.idle(100);
    const b0 = w.battles.length, h0 = w.ctx.state.wireHits || 0; w.idle(100); to(w, ...C(s.b(2))); w.idle(200);
    const ok = !mid && !far.length && !near.length && verb === 'Cut trip wire' && w.flags[key(`wire${wr.id}.cut`)] === true && w.battles.length === b0 && (w.ctx.state.wireHits || 0) === h0 && h0 === 0 && hitsBefore === 0;
    log.push([wr.id, !!mid, far, near, verb]); if (!ok) okCut = false; }
  w.reload(); for (const wr of wires) { const s = sides(wr); w.setSoles(...C(s.a(1))); w.idle(400); if (w.prompt()) okCut = false; }
  F.check(`f${f}: ${wires.length} wire(s): "Cut trip wire" only with her soles beside an end peg (12 px along, 16-24 px across); nothing one step further out (a tile across or along) or beside the middle; a cut wire is crossed safely and stays cut after a reload`, okCut, log);
  // 2. tripped (Chris 2026-12-10: damage, not a fight): a hit of WIRE_HIT (never the last HP), a short stop, NO battle,
  //    the wire is spent (crossing back is free)
  w = mk(); let okTrip = true; const tl = [];
  for (const wr of wires) { const s = sides(wr); w.setSoles(...C(s.a(2))); w.idle(400);
    const P = w.ctx.state, b0 = w.battles.length, hp0 = DMG(w); to(w, ...C(s.b(2))); const hp1 = DMG(w), m0 = w.msgs.length ? w.msgs[w.msgs.length - 1] : '';
    const [hx, hy] = w.soles(); w.frame({ x: 1, y: 0, m: 1 }, 16); const still = Math.hypot(w.soles()[0] - hx, w.soles()[1] - hy) < 0.01;
    w.idle(700); const n1 = w.battles.length - b0;
    to(w, ...C(s.a(2))); w.idle(700); const n2 = w.battles.length - b0, hp2 = DMG(w);
    tl.push([wr.id, hp1 - hp0, n1, n2, still]); if (!(n1 === 0 && n2 === 0 && hp1 - hp0 === 12 && hp2 === hp1 && still && /tripped a wire/.test(m0) && !/bandit/i.test(m0) && w.flags[key(`wire${wr.id}.spent`)] === true && P.wireHits >= 1)) okTrip = false; }
  F.check(`f${f}: walking through a live wire = a hit of 12% max HP and a short stop, NO battle, the wire is spent (crossing back is free)`, okTrip, tl);
  // 3. spikes: a small hit, thrown back two tiles the way she came, the patch stays up
  w = mk(); let okSp = true; const sl = []
  for (let i = 0; i < patches.length; i++) { const cs = patches[i], x0 = Math.min(...cs.map(c => c[0])), x1 = Math.max(...cs.map(c => c[0])), y0 = Math.min(...cs.map(c => c[1])), y1 = Math.max(...cs.map(c => c[1]));
    const tries = [[[x0 - 3, y0], [1, 0]], [[x1 + 3, y0], [-1, 0]], [[x0, y0 - 3], [0, 1]], [[x0, y1 + 3], [0, -1]]];
    const clear = ([c, d]) => [0, 1, 2].every(k => { const q = [c[0] + d[0] * k, c[1] + d[1] * k]; return w.free(...C(q)) && !patches.some((p, j) => j !== i && p.some(z => z[0] === q[0] && z[1] === q[1])) && !wires.some(wr => wr.cells.some(z => z[0] === q[0] && z[1] === q[1])); });
    const t = tries.find(clear); if (!t) { sl.push([i, 'no clear approach']); continue; }
    const [c, d] = t; w.setSoles(...C(c)); w.idle(400); const st = w.ctx.state, h0 = st.hits || 0;
    for (let n = 0; n < 200 && (st.hits || 0) === h0; n++) { w.frame({ x: d[0], y: d[1], m: 1 }, 16); }
    w.idle(500); const [sx, sy] = w.soles(), edge = d[0] > 0 ? x0 * 48 - sx : d[0] < 0 ? sx - (x1 + 1) * 48 : d[1] > 0 ? y0 * 48 - sy : sy - (y1 + 1) * 48;
    const ok = (st.hits || 0) === h0 + 1 && edge >= 88 && edge <= 100 && w.flags[key(`spike${i}.sprung`)] === true && st.patches[i].up;
    sl.push([i, d, 'back ' + edge.toFixed(0) + ' px from the patch']); if (!ok) okSp = false; }
  w.reload(); const stillUp = patches.every((p, i) => !w.flags[key(`spike${i}.sprung`)] || w.ctx.state.patches[i].up);
  F.check(`f${f}: ${patches.length} spike patch(es): one hit each, thrown back ~2 tiles (96 px) from the patch, the spikes stay up after a reload`, okSp && stillUp, sl);
}
F.done('tripwires-and-spikes.unit');
