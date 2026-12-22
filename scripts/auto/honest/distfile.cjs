'use strict';
// Where a check reads a file of the built game. The served build is made of exactly these tracked files (scripts/acts/build_cloud_dist.sh:
// the frozen runtime baseline, then public/ over it), so without HONEST_DIST the repository itself is the source and no machine's
// work folder is needed. HONEST_DIST=<a built dist> reads that build instead.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../..'), BASE = path.join(ROOT, 'runtime/baselines');
module.exports = function distfile(rel) {
  const dirs = process.env.HONEST_DIST ? [process.env.HONEST_DIST] : [path.join(ROOT, 'public')].concat(fs.readdirSync(BASE).sort().reverse().map(d => path.join(BASE, d)));
  for (const d of dirs) { const p = path.join(d, rel); if (fs.existsSync(p)) return p; }
  throw new Error(`${rel} not found in ${dirs.join(', ')}`);
};
