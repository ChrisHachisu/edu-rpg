'use strict';
// Preload for any probe: its seeded saves carry a REAL child's hero instead of the probes' level 50 / 9999 HP one.
//   KID_GRADE=1|3|6 NODE_OPTIONS="-r <this file>" node scripts/acts/probe/mech/<mechanic>.cjs
// Level, HP, attack, gear: the jump menu's record of the dungeon's own door (public/acts-hifi/jump-points.json, honest-player
// grade 3 runs). Grade 1 gets the last record that is at least two levels lower (a child who fought less). Quiz: the grade.
// The dungeon is read from the probe's save (mapId, or the landmark cell it starts beside) or from KID_DUNGEON.
const path = require('path'), fs = require('fs'), ROOT = path.resolve(__dirname, '../../..');
if (process.env.KID_GRADE) {
  const L = require('./lib.cjs'), save0 = L.save, grade = String(process.env.KID_GRADE);
  const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-hifi/jump-points.json'), 'utf8')), LM = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-hifi/manifest.json'), 'utf8')).landmarks;
  const ISLE = { frostfallPeaks: 'frostfallCavern', stormreachIsles: 'stormreachSpire', sunkenTempleIsle: 'sunkenTempleDungeon', twilightRealm: 'twilightDungeon' };
  const rec = id => { for (const a of J.acts) for (const p of a.places) if (p.id === id) { let n = p.points[0].r; if (grade === '1') { const lv = J.records[n].level - 2; while (n > 0 && J.records[n].level > lv) n--; } return n; } return null; };
  L.save = o => { const s = save0(o), m = o && o.mapId; let id = process.env.KID_DUNGEON || ISLE[m] || m;
    if (m === 'overworld' && !process.env.KID_DUNGEON) { const l = LM.find(q => q.exit && q.exit[0] === o.x && q.exit[1] === o.y && !q.virtual); id = l && l.mapId; }
    const n = rec(id); if (n === null) { console.log(`[kid] no record for ${id}: probe hero kept`); return s; }
    const r = J.records[n]; for (const k of ['level', 'exp', 'expToNext', 'maxHp', 'atk', 'def', 'spd', 'equipment']) s.player[k] = JSON.parse(JSON.stringify(r[k]));
    s.player.hp = r.maxHp; s.player.quizDifficulty = grade;
    for (const it of r.inventory || []) if (!s.player.inventory.some(i => i.itemId === it.itemId)) s.player.inventory.push({ ...it });   // her bag, as _real.cjs: the probes' fights heal from it under half HP
    console.log(`[kid] ${id}: grade ${grade}, record ${n}: level ${r.level}, ${r.maxHp} HP, atk ${r.atk}, def ${r.def}`); return s; };
}
