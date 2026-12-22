'use strict';
// Iron Mine: she rode the only cart across, lost a battle further down, woke in town and walks in again. The cart must
// come back to her (before 22 Dec 2026 it stood across the chasm for good: no way on). Floor 1 from the overworld mouth
// with the cart left at N; floor 2 by the real stairs with both carts left at their far stops; then both floors are solved.
//   NODE_PATH=... PROBE_URL=... PROBE_OUT=<dir> node scripts/acts/probe/mech/mine-return.cjs
const fs = require('fs'), path = require('path'); const { Run } = require('./_a-lib.cjs');
const ID = 'ironMine', plan = f => JSON.parse(fs.readFileSync(path.join(process.env.D2_PLANS, `${ID}-f${f}.json`), 'utf8'));
(async () => {
  const R = new Run(ID, { bossId: 'oreColossus', name: 'mine-return', flags: { 'd2.ironMine.f1.cart0.at.N': true, 'd2.ironMine.f1.sw.J': true, 'd2.ironMine.f2.cart0.at.M': true, 'd2.ironMine.f2.sw.J': true, 'd2.ironMine.f2.cart1.at.Q': true, 'd2.ironMine.f2.sw.K': true } });
  try { if (!(await R.start())) throw new Error('could not enter');
    for (const f of [1, 2]) { await R.page.waitForTimeout(900);
      const s = await R.ev(() => ({ back: !!window.__A.mstate().unstranded, carts: window.__A.mstate().carts.map(c => c.at), msg: window.__A.msgs().slice(-1)[0] || '' })); await R.shot(`f${f}-cart-back`); await R.dismiss();
      R.rec(`f${f}: walking in with the cart(s) left across the chasm, a cart rolls back to where she can use it and one line says so`, s.back && /rolls back/.test(s.msg), s);
      const goal = plan(f).assets.find(a => a.kind === 'stairsNext'); let ok = false, last = -1;
      for (let k = 0; k < 8 && !ok; k++) { ok = await R.ev(g => !!window.__A.plan({ centre: g }), [goal.x, goal.y]); if (ok) break;
        for (const c of (await R.ev(() => window.__A.mstate().carts.map(c => [c.x, c.y, c.id]))).sort((a, b) => (a[2] === last) - (b[2] === last))) { const v = await R.use(c[0], c[1], 'Ride cart'); if (v) { last = c[2]; await R.page.waitForTimeout(300); await R.page.waitForFunction(() => !window.__A.mstate().ride, { timeout: 30000 }).catch(() => {}); await R.page.waitForTimeout(400); break; } } }
      if (!R.rec(`f${f}: from there the stairs can be reached`, ok)) break; await R.stairs(goal, f + 1); }
  } catch (e) { R.rec('probe crashed', false, String(e && e.stack || e).slice(0, 500)); }
  process.exit((await R.finish()) ? 1 : 0);
})();
