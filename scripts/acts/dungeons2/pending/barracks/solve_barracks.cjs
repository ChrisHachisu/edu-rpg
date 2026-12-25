'use strict';
// Solver / checker for the PENDING Demon Barracks plans (r6, 10 Dec 2026). It runs the game's own guard-lanterns.js
// (vision cones: each guard's field of view from its eyes, cut by walls, turning with it; the drawn polygon is the
// trigger) in the node harness, and proves, at every grade tier, that a child walking at her real pace can reach the
// stairs (or the boss) without being seen, waiting where she must.
//
// Time runs in quarter ticks. She steps one cell in the time a child of the tier takes (her 260 px/s full-stick walk x
// 0.75 / 0.85 / 0.95 for grades 1-2 / 3-4 / 5-6) and may wait any number of quarter ticks. A cell she is in must stay
// unseen from the moment she enters it until the tier's reaction time AFTER she leaves it (700 / 500 / 350 ms: a child
// who moves that late is still not seen). "Seen" for a cell over a quarter tick: any of 9 points of it (its middle and
// 8 points 9 px from it) inside any live guard's cone at 3 moments of it.
// Proven per floor and tier: from EVERY phase of the beat she arrives in, an unseen walk to the goal exists; from every
// alcove at every phase too; and every vault chest can be fetched unseen on the way. The young-tier walk from phase 0
// is written to the plan as its route; the cells ever seen as the zone everSeen; .cones.json gets the cones drawn in
// the preview.
//   node solve_barracks.cjs <plan dir> [--write]
const fs = require('fs'), path = require('path');
const DIR = path.resolve(process.argv[2] || __dirname), WRITE = process.argv.includes('--write');
process.env.D2_PLANS = DIR;
const U = require(path.resolve(__dirname, '../../../probe/mech/_b-unit-lib.cjs'));
const TIERS = { young: { speed: 0.75, react: 700 }, mid: { speed: 0.85, react: 500 }, high: { speed: 0.95, react: 350 } };
const BLOCK = new Set(['chest', 'save', 'sign']), WAY = new Set(['stairsPrev', 'stairsNext', 'mouth']), NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
let allPass = true;

function solveFloor(fid) {
  const H = U.load('guard-lanterns'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic, plan = c.rawPlan;
  M.load(c); const S = c.state, md = S.M, P = md.period, ms = S.ms, Q = 4, UN = P * Q, uMs = ms / Q;
  if (!md.cones) throw new Error('the module is not in cone mode');
  const W = plan.width, Hh = plan.height, idx = (x, y) => y * W + x;
  const walk = new Uint8Array(W * Hh);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) walk[idx(x, y)] = plan.rows[y][x] === '.' ? 1 : 0;
  for (const a of plan.assets) { if (BLOCK.has(a.kind)) walk[idx(a.x, a.y)] = 0; if (a.kind === 'stairsPrev' || a.kind === 'mouth') { walk[idx(a.x, a.y)] = 0; if (a.y + 1 < Hh && a.kind === 'stairsPrev') walk[idx(a.x, a.y + 1)] = 0; } }
  const goalA = plan.assets.find(a => a.kind === 'stairsNext' || a.kind === 'boss'), goal = idx(goalA.x, goalA.y); walk[goal] = 1;
  if (goalA.kind === 'stairsNext' && goalA.y + 1 < Hh && walk[idx(goalA.x, goalA.y + 1)]) { /* standing under the stairs fires them: it is the goal too */ }
  const isGoal = i => i === goal || (goalA.kind === 'stairsNext' && i === idx(goalA.x, goalA.y + 1));
  // seen[t * N + i]: cell i seen during quarter tick t
  const N = W * Hh, seen = new Uint8Array(UN * N);
  for (let t = 0; t < UN; t++) for (const g of md.guards) for (let s = 0; s < 3; s++) {
    const poly = Lg.visionPoly(c, md, g, (t + s / 3) / Q); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let cy = Math.max(0, Math.floor((y0 - 24) / 48)); cy <= Math.min(Hh - 1, Math.floor((y1 + 24) / 48)); cy++)
      for (let cx = Math.max(0, Math.floor((x0 - 24) / 48)); cx <= Math.min(W - 1, Math.floor((x1 + 24) / 48)); cx++) {
        const i = idx(cx, cy); if (!walk[i] || seen[t * N + i]) continue;
        for (let k = 0; k < 9; k++) if (Lg.inPoly(poly, cx * 48 + 24 + ((k % 3) - 1) * 9, cy * 48 + 24 + (Math.floor(k / 3) - 1) * 9)) { seen[t * N + i] = 1; break; } } }
  const ever = new Set(); for (let t = 0; t < UN; t++) for (let i = 0; i < N; i++) if (seen[t * N + i]) ever.add(i);
  const clear = (i, t0, t1) => { for (let t = t0; t <= t1; t++) if (seen[(((t % UN) + UN) % UN) * N + i]) return false; return true; };
  const startA = plan.assets.find(a => a.kind === 'mouth' || a.kind === 'stairsPrev');
  let start = -1; { const q = [[startA.x, startA.y]], sn = new Set([idx(startA.x, startA.y)]);   // the nearest cell she can stand on
    for (let h = 0; h < q.length && start < 0; h++) { const [x, y] = q[h]; for (const [dx, dy] of NB) { const nx = x + dx, ny = y + dy, j = idx(nx, ny); if (nx < 0 || ny < 0 || nx >= W || ny >= Hh || sn.has(j) || plan.rows[ny][nx] !== '.') continue; sn.add(j); if (walk[j]) { start = j; break; } q.push([nx, ny]); } } }
  const alcoves = (plan.zones || []).filter(z => z.kind === 'alcove').flatMap(z => z.cells.map(q => idx(q[0], q[1])));
  const chests = plan.assets.filter(a => a.kind === 'chest').map(a => NB.map(([dx, dy]) => idx(a.x + dx, a.y + dy)).filter(j => walk[j]));
  const out = { tiers: {}, alcoves: alcoves.length, ever: ever.size, hiddenAlcoveCells: alcoves.filter(a => !ever.has(a)).length,
    alcovesWithAHiddenCell: (plan.zones || []).filter(z => z.kind === 'alcove').filter(z => z.cells.some(q => !ever.has(idx(q[0], q[1])))).length + '/' + (plan.zones || []).filter(z => z.kind === 'alcove').length };
  for (const tn in TIERS) {
    const T = TIERS[tn], k = Math.ceil(48 / (260 * T.speed) * 1000 / uMs), m = Math.ceil(T.react / uMs);
    // edges: wait 1 unit (cell clear t..t+1+m), step k units (A clear t..t+k/2+m, B clear t+k/2..t+k+m); goal: B needs nothing
    const ok = new Uint8Array(N * UN);                       // can reach the goal unseen from (cell, t)
    const stack = [];
    for (let t = 0; t < UN; t++) ok[goal * UN + t] = 1, stack.push(goal * UN + t);
    if (goalA.kind === 'stairsNext' && walk[idx(goalA.x, goalA.y + 1)]) { const j = idx(goalA.x, goalA.y + 1); for (let t = 0; t < UN; t++) { ok[j * UN + t] = 1; stack.push(j * UN + t); } }
    const hk = Math.floor(k / 2);
    while (stack.length) { const s = stack.pop(), b = Math.floor(s / UN), tb = s % UN;     // predecessors of (b, tb)
      // wait in b: (b, tb-1) -> (b, tb)
      { const t = (tb - 1 + UN) % UN, p = b * UN + t; if (!ok[p] && clear(b, t, t + 1 + m)) { ok[p] = 1; stack.push(p); } }
      // step a -> b taking k units: (a, tb-k) -> (b, tb)
      const bx = b % W, by = Math.floor(b / W);
      for (const [dx, dy] of NB) { const ax = bx + dx, ay = by + dy; if (ax < 0 || ay < 0 || ax >= W || ay >= Hh) continue; const a = idx(ax, ay); if (!walk[a] || isGoal(a)) continue;
        const t = (tb - k + UN) % UN, p = a * UN + t; if (ok[p]) continue;
        if (clear(a, t, t + hk + m) && (isGoal(b) || clear(b, t + hk, t + k + m))) { ok[p] = 1; stack.push(p); } } }
    const fromStart = []; for (let t = 0; t < UN; t++) fromStart.push(!!ok[start * UN + t]);
    let alcBad = 0; for (const a of alcoves) { if (ever.has(a)) continue; for (let t = 0; t < UN; t++) if (!ok[a * UN + t]) alcBad++; }   // a hidden alcove cell: a way on from it at every phase
    let darkBad = 0, dark = 0; for (let i = 0; i < N; i++) if (walk[i] && !isGoal(i)) for (let t = 0; t < UN; t++) if (clear(i, t, t + m)) { dark++; if (!ok[i * UN + t]) darkBad++; }
    // forward: the shortest unseen walk from each start phase (time), the route from phase 0, the vault chests on the way
    const fwd = (src, t0, goalFn) => { const prev = new Int32Array(N * UN).fill(-2), q = [src * UN + t0]; prev[q[0]] = -1; let end = -1;
      for (let h = 0; h < q.length; h++) { const s = q[h], a = Math.floor(s / UN), t = s % UN, steps = Math.floor(h); if (goalFn(a)) { end = s; break; }
        const cand = []; const tw = (t + 1) % UN; if (clear(a, t, t + 1 + m)) cand.push([a * UN + tw, 1]);
        const ax = a % W, ay = Math.floor(a / W); for (const [dx, dy] of NB) { const bx = ax + dx, by = ay + dy; if (bx < 0 || by < 0 || bx >= W || by >= Hh) continue; const b = idx(bx, by); if (!walk[b]) continue;
          if (clear(a, t, t + hk + m) && (goalFn(b) || clear(b, t + hk, t + k + m))) cand.push([b * UN + (t + k) % UN, k]); }
        for (const [s2] of cand) if (prev[s2] === -2) { prev[s2] = s; q.push(s2); } }
      if (end < 0) return null; const path = []; let s = end; while (s !== -1) { path.push(s); s = prev[s]; } path.reverse();
      let units = 0, waits = 0; for (let i = 1; i < path.length; i++) { const a = Math.floor(path[i - 1] / UN), b = Math.floor(path[i] / UN); if (a === b) { units++; waits++; } else units += k; }
      return { cells: path.map(s => Math.floor(s / UN)), end: path[path.length - 1] % UN, sec: units * uMs / 1000, waitSec: waits * uMs / 1000 }; };
    // the BFS above counts steps, not units: a wait (1 unit) and a step (k units) differ; good enough for a route, and the
    // timing reported is the walk found, not a minimum
    let worst = 0, worstWait = 0, route = null; const slow = [];
    for (let t0 = 0; t0 < UN; t0 += Q) { const r = fwd(start, t0, isGoal); if (!r) { slow.push(t0); continue; } if (t0 === 0) route = r; if (r.sec > worst) { worst = r.sec; worstWait = r.waitSec; } }
    // vaults: start (phase 0) -> beside a chest -> the goal, unseen
    const vault = chests.map(adj => { const r1 = fwd(start, 0, a => adj.includes(a)); if (!r1) return false; const r2 = fwd(r1.cells[r1.cells.length - 1], r1.end, isGoal); return !!r2; });
    if (process.env.DUMP === tn) {                                  // ASCII: R = reached unseen from the start (some phase), G = can still finish, both = B
      const reach = new Uint8Array(N), q = []; for (let t0 = 0; t0 < UN; t0++) { const s0 = start * UN + t0; q.push(s0); }
      const seenS = new Uint8Array(N * UN); for (const s0 of q) seenS[s0] = 1;
      for (let h = 0; h < q.length; h++) { const s0 = q[h], a = Math.floor(s0 / UN), t = s0 % UN; reach[a] = 1;
        const nx = []; if (clear(a, t, t + 1 + m)) nx.push(a * UN + (t + 1) % UN);
        const ax = a % W, ay = Math.floor(a / W); for (const [dx, dy] of NB) { const b = idx(ax + dx, ay + dy); if (!walk[b]) continue; if (clear(a, t, t + hk + m) && clear(b, t + hk, t + k + m)) nx.push(b * UN + (t + k) % UN); }
        for (const s2 of nx) if (!seenS[s2]) { seenS[s2] = 1; q.push(s2); } }
      const fin = new Uint8Array(N); for (let i = 0; i < N; i++) for (let t = 0; t < UN; t++) if (ok[i * UN + t]) { fin[i] = 1; break; }
      for (let y = 0; y < Hh; y++) { let l = ''; for (let x = 0; x < W; x++) { const i = idx(x, y); l += plan.rows[y][x] !== '.' ? '#' : !walk[i] ? 'o' : reach[i] && fin[i] ? 'B' : reach[i] ? 'R' : fin[i] ? 'G' : '.'; } console.log(l); } }
    const pass = fromStart.every(Boolean) && alcBad === 0 && slow.length === 0 && vault.every(Boolean);
    out.tiers[tn] = { ok: pass, stepUnits: k, marginUnits: m, phasesWithAWay: fromStart.filter(Boolean).length + '/' + UN, alcoveStatesStuck: alcBad,
      darkStates: dark, darkStatesThatCannotFinishUnseen: darkBad, sec: +worst.toFixed(1), waitSec: +worstWait.toFixed(1), chestsFetchedUnseen: vault.filter(Boolean).length + '/' + vault.length, route };
    if (!pass) allPass = false;
  }
  // corridor widths: across every guard's straight lane cell (not at a turn), the floor run across it, alcoves left out
  const alc = new Set(alcoves); let wmax = 0;
  for (const g of md.guards) for (let t = 0; t < P; t++) { const p = g.seq[t], q = g.seq[(t + 1) % P]; if (p[2] !== q[2] || p[3] !== q[3]) continue;
    if (g.asset.waypoints.some(w => Math.abs(w[0] - p[0]) + Math.abs(w[1] - p[1]) <= 2)) continue;   // a corner or an end of the beat
    const ox = p[3] !== 0 ? 1 : 0, oy = p[2] !== 0 ? 1 : 0;
    const run = (cx, cy) => { let n = 1; for (const s of [1, -1]) for (let d = 1; d < 12; d++) { const x = cx + ox * s * d, y = cy + oy * s * d; if (plan.rows[y][x] !== '.' || alc.has(idx(x, y))) break; n++; } return n; };
    // a two-wide side way joining the corridor is a junction, not width: the width is the least run over the cell and its two neighbours along the lane
    const n = Math.min(run(p[0], p[1]), run(p[0] + p[2], p[1] + p[3]), run(p[0] - p[2], p[1] - p[3]));
    wmax = Math.max(wmax, n); }
  out.laneWidthMax = wmax;
  // the cones for the preview: each guard at four moments
  out.cones = md.guards.map(g => ({ guard: g.id, polys: [0, 0.25, 0.5, 0.75].map(f => Lg.visionPoly(c, md, g, f * P).map(q => [+q[0].toFixed(1), +q[1].toFixed(1)])) }));
  out.plan = plan; out.start = [start % W, Math.floor(start / W)]; out.ever = [...ever].map(i => [i % W, Math.floor(i / W)]);
  return out;
}

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const files = fs.readdirSync(DIR).filter(f => /^demonBarracks-f\d\.json$/.test(f) && (!ONLY || ONLY.some(o => f.includes('-f' + o + '.')))).sort();
for (const f of files) {
  const fid = f.replace('.json', ''); let r;
  try { r = solveFloor(fid); } catch (e) { console.log(fid, 'ERROR', e.stack); allPass = false; continue; }
  const line = Object.entries(r.tiers).map(([k, v]) => `${k}:${v.ok ? 'PASS' : 'FAIL'} phases ${v.phasesWithAWay} alcStuck ${v.alcoveStatesStuck} worst ${v.sec}s (wait ${v.waitSec}s) chests ${v.chestsFetchedUnseen} dark ${v.darkStatesThatCannotFinishUnseen}/${v.darkStates}`).join(' | ');
  console.log(`${fid}: lane width max ${r.laneWidthMax}, alcoves ${r.alcoves} cells, hidden ${r.hiddenAlcoveCells}, alcoves with a hidden cell ${r.alcovesWithAHiddenCell} | ${line}`);
  if (r.laneWidthMax > 2) { console.log(`${fid}: FAIL a guard lane is wider than 2`); allPass = false; }
  const [ah, an] = r.alcovesWithAHiddenCell.split('/').map(Number); if (ah !== an || an === 0) { console.log(`${fid}: FAIL an alcove has no cell out of every cone`); allPass = false; }
  if (WRITE) {
    const p = r.plan, y = r.tiers.young; const route = []; for (const i of (y.route ? y.route.cells : [])) { const q = [i % p.width, Math.floor(i / p.width)]; const l = route[route.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) route.push(q); }
    const bo = p.assets.find(a => a.kind === 'boss'), e = route[route.length - 1];   // the route ends beside the boss, not on its (blocked) cell
    if (bo && e && e[0] === bo.x && e[1] === bo.y) route.pop();
    p.route = route;
    p.zones = (p.zones || []).filter(z => z.kind !== 'everSeen').concat([{ kind: 'everSeen', cells: r.ever }]);
    const tiers = {}; for (const k in r.tiers) { const { route: _r, ...rest } = r.tiers[k]; tiers[k] = rest; }
    const pass = Object.values(r.tiers).every(v => v.ok) && r.laneWidthMax <= 2 && r.alcovesWithAHiddenCell.split('/')[0] === r.alcovesWithAHiddenCell.split('/')[1];
    p.tests = { exitReachable: !!y.route, routeSteps: route.length - 1, chests: p.assets.filter(a => a.kind === 'chest').length, guards: p.assets.filter(a => a.kind === 'guard').length,
      guardLanesMaxWidth: r.laneWidthMax, alcovesWithAHiddenCell: r.alcovesWithAHiddenCell, alcoves: (p.zones || []).filter(z => z.kind === 'alcove').length, alcoveCells: r.alcoves, everSeenCells: r.ever.length,
      solver: { model: 'guard-lanterns.js vision cones (node harness); quarter ticks; child pace 0.75/0.85/0.95 x 260 px/s; a cell stays unseen until the tier reaction time after she leaves it', tiers },
      pass, summary: `${p.assets.filter(a => a.kind === 'guard').length} guards in 2-wide corridors with ${(p.zones || []).filter(z => z.kind === 'alcove').length} alcoves; ` + Object.entries(r.tiers).map(([k, v]) => `${k} ${v.ok ? 'proven' : 'NOT proven'} (worst ${v.sec} s)`).join(', ') };
    fs.writeFileSync(path.join(DIR, f), JSON.stringify(p, null, 1));
    fs.writeFileSync(path.join(DIR, fid + '.cones.json'), JSON.stringify(r.cones));
  }
}
console.log(allPass ? 'ALL FLOORS PROVEN' : 'NOT ALL PROVEN');
process.exit(allPass ? 0 : 1);
