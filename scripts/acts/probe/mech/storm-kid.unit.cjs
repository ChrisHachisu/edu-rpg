'use strict';
// How often does a CHILD get struck in the patch storm? (storm-terrace.js, 22 Dec 2026)  The child of scripts/auto/feel
// (reaction, steering noise, letting go of the stick late) plays every Spire floor against the shipped module in the
// node harness: she sees the glow start, reacts, steers for the nearest patch that leads on, lets go late, and steps
// back if she ran off it. Walls are the plan's cells. No browser: many trials in seconds.
//   D2_PLANS=<plans> node scripts/acts/probe/mech/storm-kid.unit.cjs [trials=20]
// PASS: grade 1 is struck in at most a third of its turns, never drops below a third of her HP on a floor in at least
// 90% of the trials (from full), and every trial reaches the stairs (no soft lock).
const U = require('./_b-unit-lib.cjs');
const KIDS = { 1: { rt: 700, sd: 150, noise: 20, over: 200 }, 3: { rt: 500, sd: 120, noise: 14, over: 150 }, 6: { rt: 350, sd: 80, noise: 8, over: 100 } };
const N = +(process.argv[2] || 20), SPEED = 260, DT = 1000 / 60;
let seed = 7; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
function play(fid, grade) {
  const H = U.load('storm-terrace'), c = H.ctxFor(fid), k = KIDS[grade], plan = c.rawPlan; H.state.quizDifficulty = String(grade); H.standCell(c, ...plan.route[2]); H.mod.load(c);
  const S = c.state, P = S.P, W = P.W, goal = plan.assets.find(a => a.kind === 'stairsNext' || a.kind === 'boss'), D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const walk = (x, y) => { const i = Math.floor(y / 48) * W + Math.floor(x / 48); return !!P.walk[i]; };
  const path = (a, b) => { const prev = new Map([[a.join(), null]]), q = [a]; for (let h = 0; h < q.length; h++) { const u = q[h]; if (u[0] === b[0] && u[1] === b[1]) { const o = []; let v = u; while (v) { o.push(v); v = prev.get(v.join()); } return o.reverse(); }
    for (const d of D) { const n = [u[0] + d[0], u[1] + d[1]]; if (prev.has(n.join()) || !P.walk[n[1] * W + n[0]]) continue; prev.set(n.join(), u); q.push(n); } } return []; };
  let t = 0, seq = S.seq, cells = [], tgt = null, react = 0, over = 0, dir = [0, 0], cur = 0, want = 0, next = 0, turns = 0, minHp = H.state.hp, done = false;
  const max = H.state.hp;
  while (t < 300000 && !done) {
    H.scene.showingMessage = false; H.mod.tick(c, DT); t += DT; const s = H.kit.soles(c); minHp = Math.min(minHp, H.state.hp);
    if (S.seq !== seq && S.pick) { seq = S.seq; turns++; react = Math.max(150, k.rt + gauss() * k.sd); tgt = null; }
    if (react > 0) { react -= DT; if (react > 0) { if (over > 0) over -= DT; else continue; } else { const from = [s.cx, s.cy], pk = S.pick, safe = pk.fwd.concat(pk.safe);   // the nearest of the patches; the one that leads on when it is as near
        let b = null, bd = 1e9; for (const q of safe) { const n = path(from, q).length + (pk.fwd.includes(q) ? -1.5 : 0); if (n && n < bd) { bd = n; b = q; } } tgt = b; cells = path(from, tgt).slice(1); over = 0; } }
    if (!tgt) continue;
    const at = s.cx === tgt[0] && s.cy === tgt[1], ex = tgt[0] * 48 + 24 - s.x, ey = tgt[1] * 48 + 24 - s.y;
    let v = null;
    if (over > 0) { over -= DT; v = dir; if (over <= 0) { cells = [tgt]; react = 0; tgt.wait = k.rt * 0.6; } }
    else if (at && Math.hypot(ex, ey) < 22) v = null;
    else { if (tgt.wait > 0) { tgt.wait -= DT; continue; }
      while (cells.length > 1 && Math.hypot(cells[0][0] * 48 + 24 - s.x, cells[0][1] * 48 + 24 - s.y) < 16) cells.shift();
      const q = cells[0] || tgt, dx = q[0] * 48 + 24 - s.x, dy = q[1] * 48 + 24 - s.y; next -= DT; if (next <= 0) { want = (rnd() * 2 - 1) * k.noise * Math.PI / 180; next = 350; } cur += (want - cur) * DT / 200;
      const a = Math.atan2(dy, dx) + cur; dir = v = [Math.cos(a), Math.sin(a)];
      // near the patch a child slows down and lets go: the stick is released `over` ms after she decides, and she decides early (about half of it is allowed for)
      if (q === tgt || cells.length <= 1) { const d = Math.hypot(dx, dy); if (d < SPEED * k.over / 1000 * 0.5 + 8) over = k.over * (0.5 + rnd() * 0.5); } }
    if (v) { const st = SPEED * DT / 1000, nx = s.x + v[0] * st, ny = s.y + v[1] * st; if (walk(nx, ny)) H.stand(c, nx, ny); else if (walk(nx, s.y)) H.stand(c, nx, s.y); else if (walk(s.x, ny)) H.stand(c, s.x, ny); }
    const e = H.kit.soles(c); if (Math.abs(e.cx - goal.x) + Math.abs(e.cy - goal.y) <= 1) done = true;
  }
  return { done, turns, struck: S.struck || 0, min: minHp / max, secs: t / 1000 };
}
let fail = 0;
for (const g of [1, 3, 6]) for (const fid of U.floorsOf('stormreachSpire')) {
  const r = Array.from({ length: N }, () => play(fid, g)), sum = f => r.reduce((a, b) => a + f(b), 0), rate = sum(q => q.struck) / sum(q => q.turns), low = r.filter(q => q.min < 1 / 3).length, lost = r.filter(q => !q.done).length;
  const ok = !lost && (g !== 1 || (rate <= 1 / 3 && low <= N * 0.1)); if (!ok) fail++;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${fid} grade ${g}: ${N} trials, struck in ${Math.round(rate * 100)}% of turns (${(sum(q => q.struck) / N).toFixed(1)} a floor, ${Math.round(sum(q => q.secs) / N)} s), HP under a third in ${low}, never arrived ${lost}`);
}
console.log(`storm-kid.unit: ${fail} FAIL`); process.exit(fail ? 1 : 0);
