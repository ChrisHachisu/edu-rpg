'use strict';
// qok-isle-skip (dq-tiles.js a2dIsleSkip, off by default): each Act 5 relic portal, by a real walk.
//   off: the portal opens its isle, as shipped.  '1': it opens the painted dungeon's floor 1, and the way out ends at the same portal.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5651/ node scripts/auto/checks/isle-skip.cjs
const C = require('../census/clib.cjs'); const { L } = C;
const D = { stormreachIsles: 'stormreachSpire', frostfallPeaks: 'frostfallCavern', sunkenTempleIsle: 'sunkenTempleDungeon', twilightRealm: 'twilightDungeon' };
let pass = 0, fail = 0; const ok = (c, m, d) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : ' ' + JSON.stringify(d))); };
(async () => {
  const { browser, page } = await C.open();
  for (const sw of ['0', '1']) for (const [isle, dng] of Object.entries(D)) {
    const lm = C.LANDMARKS.find(l => l.mapId === isle), want = sw === '1' ? dng : isle;
    await C.boot(page, { mapId: 'overworld', x: lm.exit[0], y: lm.exit[1] }, { extra: { 'qok-isle-skip': sw } });
    await L.walkCells(page, [lm.at], { maxMs: 20000 }); await page.waitForTimeout(3000);
    const p = await L.pos(page); ok(p.map === want, `switch ${sw}: the ${isle} portal opens ${want}`, p);
    if (sw !== '1' || p.map !== want) continue;
    const m = C.dman.floors[dng + '-f1'].assets.find(a => a.kind === 'mouth'), v = { left: [-1, 0], down: [0, 1], up: [0, -1], right: [1, 0] }[m.side];
    const spot = C.dman.floors[dng + '-f1'].land.mouth; ok(Math.hypot(p.x - spot.x, p.y - spot.y) <= 1.5 && p.floor === 1, `  she stands inside the mouth of ${dng} 1F`, { p, spot });
    let q; for (let i = 0; i < 14; i++) { await L.stick(page, v[0], v[1], 250); await page.waitForTimeout(500); q = await L.pos(page); if (q.map !== dng) break; }   // short pushes: a held stick walks on after the exit
    await page.waitForTimeout(2500); q = await L.pos(page); ok(q.map === 'overworld' && Math.hypot(q.x - lm.exit[0], q.y - lm.exit[1]) <= 2, `  walking out ends at the ${isle} portal on the overworld`, { q, exit: lm.exit });
  }
  console.log(`isle-skip: ${pass} pass, ${fail} fail`); await browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
