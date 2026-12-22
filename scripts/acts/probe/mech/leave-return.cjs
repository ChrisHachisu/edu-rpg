'use strict';
// Get it wrong, leave, come back (22 Dec 2026): for each of the nine mechanics below, on floor 2 (floor 1 for the one-floor
// forest: its mouth) with a real child's stats: put the floor in a half-done or wrong state in play, walk back out by the
// way she came, walk in again, and check that the floor is alive (module and art ready, she is on her feet with HP, the
// stick moves her), the state is what the design says, and nothing is stuck.
//   REAL_GRADE=1 node scripts/acts/probe/mech/leave-return.cjs [dungeonId ...]      (REAL stats come from the jump records)
const path = require('path'), fs = require('fs');
const F = require('../../../auto/checks/field-lib.cjs'), L = F.L, X = require('../../../auto/explore/xlib.cjs');
const ROOT = path.resolve(__dirname, '../../../..'), MAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-dungeons/manifest.json'), 'utf8')), JUMP = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-hifi/jump-points.json'), 'utf8'));
const OUT = process.env.PROBE_SHOTS || '/tmp/leave-return'; fs.mkdirSync(OUT, { recursive: true });
const IDS = ['volcanicForge', 'demonBarracks', 'sunkenTempleDungeon', 'shadowCave', 'stormNest', 'stormreachSpire', 'twilightDungeon', 'demonCastle'];
const G = String(process.env.REAL_GRADE || 1); let pass = 0, fail = 0;
const ok = (c, n, d) => { c ? pass++ : fail++; console.log(`[${c ? 'PASS' : 'FAIL'}] ${n}${d ? ' -- ' + JSON.stringify(d).slice(0, 500) : ''}`); return !!c; };
// what each mechanic is asked to do wrong, and what must be true after coming back
const WRONG = {
  volcanicForge: { do: () => { const c = __QOK_DNG2__.ctx(), lg = c.mod.logic, M = c.state.M, H = M.halls[M.order[0]]; lg.turn(c, H.turn[0]); H.turn.slice(1).forEach(t => { lg.turn(c, t); lg.turn(c, t); }); const p = lg.pour(c, H); return { rot: H.turn.map(t => t.rot), cast: p.cast }; },
    after: () => { const c = __QOK_DNG2__.ctx(), lg = c.mod.logic, M = c.state.M, H = M.halls[M.order[0]]; const s = H.molds.some(m => !m.cast) ? lg.solve(H, H.molds.filter(m => !m.cast).map(m => m.id).slice(0, 1)) : { taps: 0 }; return { rot: H.turn.map(t => t.rot), solvable: !!s, taps: s && s.taps }; }, good: (a, b) => JSON.stringify(a.rot) === JSON.stringify(b.rot) && b.solvable, say: 'the wrongly turned troughs stay as she left them and can still be solved' },
  demonBarracks: { do: () => { const c = __QOK_DNG2__.ctx(), S = c.state; c.state.K.setFlag(c, 'gone.' + S.M.guards[0].id, true); return { gone: S.M.guards[0].id }; }, after: () => __QOK_DNG2__.ctx().state.M.guards.map(g => ({ id: g.id, gone: g.gone, seen: g.seen || 0 })), good: (a, b) => b[0].gone && b.slice(1).every(g => !g.gone), say: 'the beaten guard is still gone, the other walks its beat' },
  sunkenTempleDungeon: { do: () => { const c = __QOK_DNG2__.ctx(), S = c.state; S.h.awake = true; S.h.walked = S.M.wake; c.state.K.setFlag(c, 'hunter', '1|' + S.h.at.join(',') + '|' + S.M.wake); return { at: S.h.at }; }, after: () => { const S = __QOK_DNG2__.ctx().state; return { awake: S.h.awake, busy: S.busy, battles: S.battles || 0 }; }, good: (a, b) => b.awake && !b.busy && !b.battles, say: 'the guardian is still hunting, and she is safe on the stairs' },
  shadowCave: { do: () => { const c = __QOK_DNG2__.ctx(); return { n: c.state.shadows.length }; }, after: () => ({ n: __QOK_DNG2__.ctx().state.shadows.length, pending: !!__QOK_DNG2__.ctx().state.pending }), good: (a, b) => a.n === b.n && !b.pending, say: 'the shadows prowl again, none on the landing' },
  stormNest: { do: () => ({}), after: () => ({ blown: !!__QOK_DNG2__.ctx().state.blown, lanes: (__QOK_DNG2__.ctx().state.lanes || []).length }), good: (a, b) => !b.blown && b.lanes > 0, say: 'the gusts run again, the landing is dry' },
  stormreachSpire: { do: () => ({}), after: () => ({ struck: __QOK_DNG2__.ctx().state.struck || 0, mode: __QOK_DNG2__.ctx().state.mode }), good: (a, b) => !b.struck && b.mode === 'patch', say: 'no bolt on the landing for the first turns' },
  twilightDungeon: { do: () => ({}), after: () => ({ hop: !!__QOK_DNG2__.ctx().state.hop, pads: __QOK_DNG2__.ctx().state.pads.length, alpha: __QOK_DNG2__.ctx().scene.hero.alpha }), good: (a, b) => !b.hop && b.pads >= 2 && b.alpha === 1, say: 'the portals are awake, she is whole' },
  demonCastle: { do: () => ({}), after: () => ({ fall: !!__QOK_DNG2__.ctx().state.fall, swap: __QOK_DNG2__.ctx().state.swap, alpha: __QOK_DNG2__.ctx().scene.hero.alpha }), good: (a, b) => !b.fall && !b.swap && b.alpha === 1, say: 'her controls are her own outside the mirror rooms' }
};
const st = page => page.evaluate(() => { const g = window.__PHASER_GAME__, w = g.scene.getScene('WorldMapScene'), p = window.__GAME_STATE__.player.state, d = window.__QOK_DNG2__.state(); return { map: w.currentMapId, floor: w.currentFloor || 1, hp: p.hp, maxHp: p.maxHp, x: w.hero.x, y: w.hero.y, ready: !!(d.module && d.art === 'ready' && d.mask === 'ready'), battle: g.scene.isActive('BattleScene') }; });
const TILES = [9, 6];
async function to(page, tile) { for (let k = 0; k < 4; k++) {
    // off the landing first: stairs fire when she walks INTO them
    const goal = await page.evaluate(t => { const m = window.__PHASER_GAME__.scene.getScene('WorldMapScene').mapData; for (let y = 0; y < m.length; y++) for (let x = 0; x < m[0].length; x++) if (m[y][x] === t) return [x, y]; return null; }, tile);
    const g = await page.evaluate(X.GOTO, { goal, maxMs: 40000 }); if (g.why === 'message') { await F.dismiss(page, 12); continue; } return g; } }
(async () => {
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : IDS) {
    const S = await X.launchX(), page = S.page, land = MAN.floors[`${id}-f2`].land.fromPrev, rec = JUMP.records[JUMP.acts.flatMap(a => a.places).find(p => p.map === id).points[0].r], W = WRONG[id];
    try {
      const sv = L.save({ mapId: id, floor: 2, x: land.x, y: land.y, flags: { ...L.allFlags(), ...F.ALLB }, inventory: F.INV, completedQuests: F.QUESTS });
      for (const k of ['level', 'hp', 'maxHp', 'atk', 'def', 'spd', 'equipment']) sv.player[k] = JSON.parse(JSON.stringify(rec[k])); sv.player.hp = rec.maxHp; sv.player.quizDifficulty = G;
      await X.boot(page, sv, { slots: true }); await F.settle(page); await F.dismiss(page, 12); await L.noEncounters(page);
      const s0 = await st(page); ok(s0.map === id && s0.floor === 2 && s0.ready, `${id}: floor 2 is alive after Continue on its landing`, s0);
      const a = await page.evaluate(W.do); await page.waitForTimeout(2500); await F.dismiss(page, 12);
      const g1 = await to(page, 6); await page.waitForTimeout(1500); await F.settle(page); const s1 = await st(page);
      ok(s1.floor === 1 && s1.ready, `${id}: she walks back out to floor 1`, { g1, s1 }); await L.noEncounters(page); await F.dismiss(page, 12);
      await page.waitForTimeout(6000);                                   // a child stops here for a moment: the landing must be a safe place to stand
      const s1b = await st(page); ok(s1b.hp === s1.hp && !s1b.battle && Math.hypot(s1b.x - s1.x, s1b.y - s1.y) < 2, `${id}: standing 6 s on the floor-1 landing costs nothing and moves her nowhere`, { s1, s1b });
      const g2 = await to(page, 9); await page.waitForTimeout(1500); await F.settle(page); const s2 = await st(page), b = await page.evaluate(W.after);
      ok(s2.floor === 2 && s2.ready && s2.hp > 0 && !s2.battle && W.good(a, b), `${id}: back on floor 2, ${W.say}`, { g2, a, b });
      await L.noEncounters(page); await F.dismiss(page, 12); await page.waitForTimeout(6000); const s3 = await st(page);
      ok(s3.hp === s2.hp && !s3.battle && s3.floor === 2 && Math.hypot(s3.x - s2.x, s3.y - s2.y) < 2, `${id}: standing 6 s on the floor-2 landing costs nothing and moves her nowhere`, { s2, s3 });
      await X.jpeg(page, OUT, `leave-return-${id}`);
      let moved = 0; for (const [vx, vy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const p = await st(page); await L.stick(page, vx, vy, 250); const q = await st(page); moved = Math.max(moved, Math.hypot(q.x - p.x, q.y - p.y)); if (moved > 20) break; }
      ok(moved > 20, `${id}: and she walks on`, { moved });
    } catch (e) { ok(false, `${id}: ran`, String(e && e.message || e).slice(0, 300)); }
    await S.browser.close().catch(() => {});
  }
  console.log(`leave-return: ${pass + fail} checks, ${fail} FAIL`); process.exit(fail ? 1 : 0);
})();
