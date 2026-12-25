'use strict';
// Preload: play a mechanic probe with a REAL child's hero instead of the probes' level 50 / 9999 HP one.
//   REAL_GRADE=1 node -r ./scripts/acts/probe/mech/_real.cjs scripts/acts/probe/mech/<mechanic>.cjs
// Level, stats and gear are the jump menu's record for the entrance of that probe's dungeon (honest-player
// median, public/acts-hifi/jump-points.json); REAL_GRADE (1, 3, 6; default 3) is the school grade in the save,
// which the modules' kid timing reads. REAL_RECORD=<n> forces a record. No video (scripts/auto/clips/record.cjs does that).
const fs = require('fs'), path = require('path');
const JUMP = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../public/acts-hifi/jump-points.json'), 'utf8'));
const L = require('../lib.cjs'), save0 = L.save, grade = String(process.env.REAL_GRADE || 3);
const src = fs.readFileSync(path.resolve(process.argv[1]), 'utf8');
const places = JUMP.acts.flatMap(a => a.places).filter(p => p.kind === 'dungeon');
const place = places.map(p => ({ p, i: src.search(new RegExp(`['"]${p.map}['"]`)) })).filter(q => q.i >= 0).sort((a, b) => a.i - b.i)[0];
const n = process.env.REAL_RECORD !== undefined ? +process.env.REAL_RECORD : place ? place.p.points[0].r : NaN, r = JUMP.records[n];
if (!r) throw new Error('_real: no jump record for this probe; set REAL_RECORD');
console.log(`[INFO] real stats: ${place ? place.p.map : '?'} record ${n}: level ${r.level}, HP ${r.maxHp}, ATK ${r.atk}, DEF ${r.def}; grade ${grade}`);
L.save = o => { const s = save0(o);
  for (const k of ['level', 'exp', 'expToNext', 'hp', 'maxHp', 'atk', 'def', 'spd', 'equipment']) s.player[k] = JSON.parse(JSON.stringify(r[k]));
  s.player.hp = s.player.maxHp; s.player.quizDifficulty = grade;
  for (const it of r.inventory) if (!s.player.inventory.some(i => i.itemId === it.itemId)) s.player.inventory.push({ ...it });
  return s; };
