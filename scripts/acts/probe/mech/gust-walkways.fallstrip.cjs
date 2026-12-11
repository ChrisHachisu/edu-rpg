'use strict';
// SNFALL frame strip: enters Storm Nest like the probe, stands on a floor-1 walkway until a gust blows her off,
// records the page (WebM) through the fall and cuts STRIP_N frames (default 12) from the edge to standing into
// <STRIP_OUT>/frames/ plus one strip image <STRIP_OUT>/fall-strip.png (ffmpeg + python3 PIL).
//   NODE_PATH=/opt/node-tools/node_modules D2_PLANS=... PROBE_URL=http://127.0.0.1:5631/ STRIP_OUT=<dir> node scripts/acts/probe/mech/gust-walkways.fallstrip.cjs
const fs = require('fs'), path = require('path'), cp = require('child_process');
const L = require('../lib.cjs');
const OUT = process.env.STRIP_OUT || path.resolve('fallstrip'); fs.mkdirSync(OUT + '/video', { recursive: true });
let tLaunch = 0; const launch0 = L.launch; L.launch = async (o = {}) => { const r = await launch0({ ...o, video: OUT + '/video' }); tLaunch = Date.now(); return r; };
const { Run } = require('./_a-lib.cjs');
const PLANS = process.env.D2_PLANS || '/home/user/work/plans/out';
const plan = f => JSON.parse(fs.readFileSync(path.join(PLANS, `stormNest-f${f}.json`), 'utf8'));
const GUST = fs.readFileSync(path.join(__dirname, 'gust-walkways.cjs'), 'utf8').match(/const GUST = `([\s\S]*?)`;/)[1];
(async () => {
  const P1 = plan(1), N = P1.totalFloors, boss = plan(N).assets.find(a => a.kind === 'boss');
  const R = new Run('stormNest', { bossId: boss.id, name: 'gust-fallstrip' }); let t0 = 0, tA = 0, tB = 0;
  try {
    if (!(await R.start())) throw new Error('could not enter');
    t0 = await R.ev(() => performance.timeOrigin);
    await R.ev(GUST); const lane = P1.zones.find(z => z.kind === 'gustLane');
    let g = null; for (const c of lane.cells.slice(Math.floor(lane.cells.length / 2)).concat(lane.cells)) { g = await R.ev(([c2]) => window.__GUST.go({ cell: c2, grow: -8 }), [c]); if (g.ok || g.why !== 'no-path') break; }
    await R.ev(() => window.__A.clearMsgs());
    await R.page.waitForFunction(() => { const s = window.__A.mstate(); return s && s.blown && s.blown.stage === 'tip'; }, { timeout: 20000, polling: 'raf' });
    tA = await R.ev(() => performance.timeOrigin + performance.now());
    await R.page.waitForFunction(() => { const s = window.__A.mstate(); return s && !s.blown; }, { timeout: 20000, polling: 'raf' });
    tB = await R.ev(() => performance.timeOrigin + performance.now());
    await R.page.waitForTimeout(900); await R.shot('after-fall');
  } catch (e) { console.log('strip error', e && e.message); }
  const vid = R.page.video(); await R.page.context().close(); const vp = await vid.path(); await R.browser.close();
  fs.writeFileSync(OUT + '/timing.json', JSON.stringify({ t0, tLaunch, offA: tA - tLaunch, offB: tB - tLaunch, tA, tB, ms: Math.round(tB - tA), video: vp }));
  console.log('fall ms', Math.round(tB - tA), 'video', vp);
})();
