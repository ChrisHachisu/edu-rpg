// Re-pick sites.json lips + walls for re-planned floors (22 Dec 2026, ship-install), with mksites.cjs's Act 1 rule (static census, two per
// size class), keeping only lips the fixed model (census SNAG_FIX=1, FIX_CENSUS=<dir>) passes.
//   SNAG_MASKS=<dir> FIX_CENSUS=<dir> node repick.cjs <censusDir> <sites.json> key...
const fs = require('fs'), path = require('path'), cp = require('child_process');
const R = __dirname;
const S = require(path.join(R, 'snaglib.cjs'));
const DV = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };
const FIXC = process.env.FIX_CENSUS; const [cen, sitesP, ...keys] = process.argv.slice(2), sites = JSON.parse(fs.readFileSync(sitesP, 'utf8'));
for (const key of keys) {
  const c = JSON.parse(fs.readFileSync(path.join(cen, key + '.json'), 'utf8')), m = S.build(key), fl = m.fl;
  const objs = (fl.assets || []).map(a => [a.x * 48 + 24, a.y * 48 + 24]).concat((fl.mech || []).map(q => [q.x * 48 + 24, q.y * 48 + 24]));
  const farObj = (x, y) => objs.every(o => Math.hypot(o[0] - x, o[1] - y) > 110);
  const picks = [], far = e => picks.every(p => Math.hypot(p.deadAt[0] - e.stop[0], p.deadAt[1] - e.stop[1]) > 60);
  // a lip the glide is meant to pass: the fixed model (census SNAG_FIX=1) does not stop there too
  const fx = FIXC ? JSON.parse(fs.readFileSync(path.join(FIXC, key + '.json'), 'utf8')).eventList.filter(e => e.nDead === e.tried) : [];
  const stillStops = e => fx.some(f => f.d === e.d && Math.hypot(f.stop[0] - e.stop[0], f.stop[1] - e.stop[1]) < 6);
  const ev = c.eventList.filter(e => e.nDead === e.tried && !e.prop && e.k48 !== null && farObj(e.stop[0], e.stop[1]) && !stillStops(e));
  for (const [cls, fn] of [['1-3', e => e.k48 <= 3], ['4-10', e => e.k48 >= 4 && e.k48 <= 10], ['11-24', e => e.k48 >= 11 && e.k48 <= 24]]) {
    const pool = ev.filter(fn); let n = 0;
    for (let i = 0; i < pool.length && n < 2; i++) { const e = pool[Math.floor((i * 7919 + 13) % pool.length)]; if (!far(e)) continue;
      const [ux, uy] = DV[e.d], cx = ux ? e.at : e.line, cy = ux ? e.line : e.at;
      let back = 0; while (back < 20 && S.free(m, cx - (back + 1) * ux + 0.5, cy - (back + 1) * uy + 0.5)) back++;
      if (back < 8) continue;
      picks.push({ cls, d: e.d, start: [cx - back * ux + 0.5, cy - back * uy + 0.5], need: back + 14, k48: e.k48, deadAt: e.stop }); n++; } }
  const w = JSON.parse(cp.execFileSync('node', [path.join(R, 'walls.cjs'), key], { maxBuffer: 1 << 26, env: process.env }).toString())[key] || [];
  const old = sites.floors[key] || {};
  sites.floors[key] = Object.assign({}, old, { lips: picks, walls: w.slice(0, 2), repicked: '22 Dec 2026 (ship-install): floor re-planned; lips from the static census (mksites.cjs Act 1 rule; only lips the fixed model passes), walls from walls.cjs' });
  console.log(key, picks.map(p => p.cls + p.d).join(' '), 'walls', w.length);
}
fs.writeFileSync(sitesP, JSON.stringify(sites, null, 1));
