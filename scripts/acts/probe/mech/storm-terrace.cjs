'use strict';
// Stormreach Spire, the patch storm (owner, 10 Dec 2026), played like a player: in by the portal isle's mouth; every
// floor crossed by a robot that walks patch to patch as a child would (when a glow starts it waits the grade tier's
// reaction time, then walks at a child's pace, 0.85 of her full-stick speed, to the safe patch nearest the stairs and
// stands still there through the strike), the stairs up, the Storm Sentinel, the way out. Also: every turn strikes at
// least 70% of the walkable cells on her screen, several bolts land spread over the struck stone with a screen flash,
// standing on a patch is never hit, standing on other stone is (small damage, knocked back a tile, the rule told
// once and a floating number after that), and Save -> Continue out on the stone.
// PROBE_TIER = young | mid | high (grades 1-2, 3-4, 5-6; default young): run it once per tier.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5260/ PROBE_OUT=<dir> PROBE_TIER=young \
//     flock /home/user/work/e2/heavy.lock.$((RANDOM%2)) node scripts/acts/probe/mech/storm-terrace.cjs
const { Run, plan } = require('./_b-lib.cjs');
const ID = 'stormreachSpire', BOSS = 'stormSentinel', FLOORS = 6;
const KG = +(process.env.KID_GRADE || 0), TIER = process.env.PROBE_TIER || (KG >= 5 ? 'high' : KG >= 3 ? 'mid' : 'young'), GRADE = { young: '1', mid: '3', high: KG === 6 ? '6' : '5' }[TIER];   // KID_GRADE (kid_stats.cjs) sets the tier too: until 22 Dec a KID_GRADE=6 run still played the grade-1 timing
if (!GRADE) throw new Error('PROBE_TIER must be young, mid or high');

const EXTRA = `(() => { const B = window.__B, D = window.__QOK_DNG2__;
  try { window.__GAME_STATE__.player.state.quizDifficulty = '${GRADE}'; } catch (e) {}
  const W = () => window.__PHASER_GAME__.scene.getScene('WorldMapScene');
  // the share of the walkable cells on screen that this turn strikes
  const onScreen = () => { const c = B.ctx(), S = c.state, P = S.P, v = W().cameras.main.worldView; let vis = 0, str = 0;
    for (let y = 0; y < P.H; y++) for (let x = 0; x < P.W; x++) { const px = x * 48 + 24, py = y * 48 + 24;
      if (px < v.x || px > v.right || py < v.y || py > v.bottom || !P.walk[y * P.W + x]) continue; vis++; if (c.mod.logic.struckCell(P, S.pick, x, y)) str++; }
    return vis ? str / vis : 1; };
  // patch to patch, as a child: at each new glow wait the tier's reaction time, then walk (stick at 0.73: 0.85 of her
  // full speed) along the cells to the patch nearest the stairs and stand still. until(): stop when it holds.
  const patchWalk = async (o) => { o = o || {}; const c = B.ctx(), S = c.state, Lg = c.mod.logic, P = S.P, Tm = S.Tm, w = W(), f = B.fdy(), m0 = w.currentMapId, f0 = w.currentFloor || 1;
    const n0 = S.struck || 0, hp0 = window.__GAME_STATE__.player.state.hp, t0 = performance.now(), turns = [], bolts = [], sky = [], hits = [], trace = []; let seq = S.seq, cells = [], why = null, skyMax = 0, inStrike = false;
    const cell = () => [Math.floor(w.hero.x / 48), Math.floor((w.hero.y + f) / 48)];
    const free = (x, y) => P.walk[y * P.W + x] && !B.isWay(x, y) && !B.isWay(x, y - 1);
    const path = (a, b) => { const prev = new Map(), q = [a]; prev.set(a.join(), null);
      for (let h = 0; h < q.length; h++) { const [x, y] = q[h]; if (x === b[0] && y === b[1]) { const out = []; let k = q[h]; while (k) { out.push(k); k = prev.get(k.join()); } return out.reverse(); }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [x + dx, y + dy]; if (prev.has(n.join()) || !free(n[0], n[1])) continue; prev.set(n.join(), [x, y]); q.push(n); } }
      return null; };
    const goalAt = (x, y) => P.haven[y * P.W + x] && P.dist[y * P.W + x] >= 0 && P.dist[y * P.W + x] <= 1 && free(x, y);
    let react = 0, tgt = null;
    let seen = 0;                                                            // a glow already on round her: she has been watching it since it began
    { const [cx, cy] = cell(), ph = Lg.pphase(Tm, S.tick); if (S.pick && S.pick.idx === ph.idx && !ph.calm && Lg.struckCell(P, S.pick, cx, cy)) { seq = -1; seen = (ph.u - Tm.calm) * S.ms; } }
    try {
      for (;;) {
        if (w.currentMapId !== m0 || (w.currentFloor || 1) !== f0) { why = 'changed'; break; }
        if (!B.onField()) { why = 'scene'; break; }
        if (w.showingMessage) { why = 'message'; break; }
        if (performance.now() - t0 > (o.maxMs || 150000)) { why = 'timeout'; break; }
        const [cx, cy] = cell();
        if (o.until && o.until()) { why = 'until'; break; }
        if (!cells.length && goalAt(cx, cy) && Math.hypot(cx * 48 + 24 - w.hero.x, cy * 48 + 24 - (w.hero.y + f)) < 8) { why = 'arrived'; break; }
        const ph = Lg.pphase(Tm, S.tick);
        if (trace.length < 400) trace.push([Math.round(performance.now() - t0), cx, cy, Math.round(w.hero.x), Math.round(w.hero.y + f), +ph.u.toFixed(2), S.seq, S.pick && S.pick.idx === ph.idx ? 1 : 0, S.pick && Lg.struckCell(P, S.pick, cx, cy) ? 1 : 0, tgt ? tgt.join(',') : '', cells.length, S.grace > 0 ? 1 : 0, S.struck || 0]);
        if ((S.struck || 0) > n0 + hits.length) hits.push({ cell: [cx, cy], tgt, cells: cells.slice(0, 4), pick: S.pick && { safe: S.pick.safe, from: S.pick.from }, u: +ph.u.toFixed(2) });
        if (ph.strike && S.pick && S.pick.idx === ph.idx) { skyMax = Math.max(skyMax, S.spr && S.spr.sky ? S.spr.sky.alpha : 0); if (!inStrike) { inStrike = true; } }
        else if (inStrike) { inStrike = false; bolts.push((S.lastBolts || []).length); sky.push(skyMax); skyMax = 0; }
        if (S.seq !== seq && S.pick) { seq = S.seq; turns.push(Math.round(onScreen() * 100) / 100); react = performance.now() + Math.max(0, Tm.react - seen); seen = 0;
          let t = S.pick.fwd[0];
          for (const k in S.pick.reach) { const q = k.split(',').map(Number); if (goalAt(q[0], q[1])) { t = q; break; } }   // the landing by the stairs in reach: go there
          if (t && !free(t[0], t[1])) t = S.pick.safe.find(q => free(q[0], q[1])) || null;                                      // never a cell that fires the stairs
          let pth = t && path([cx, cy], t);
          if (!pth) for (const q of S.pick.safe) { pth = path([cx, cy], q); if (pth) { t = q; break; } }
          tgt = t; cells = pth ? pth.slice(1) : []; window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }
        if (performance.now() < react || !cells.length) { if (!cells.length && tgt) { const dx = tgt[0] * 48 + 24 - w.hero.x, dy = tgt[1] * 48 + 24 - (w.hero.y + f), d = Math.hypot(dx, dy);
            window.__DQ_STICK__ = d > 5 && performance.now() >= react ? { x: dx / d, y: dy / d, m: 0.5 } : { x: 0, y: 0, m: 0 }; } else window.__DQ_STICK__ = { x: 0, y: 0, m: 0 };
          await B.raf(); continue; }
        const [nx, ny] = cells[0], dx = nx * 48 + 24 - w.hero.x, dy = ny * 48 + 24 - (w.hero.y + f), d = Math.hypot(dx, dy);
        if (d < 10 && cells.length > 1) { cells.shift(); continue; }
        if (d < 6) { cells.shift(); window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; await B.raf(); continue; }
        window.__DQ_STICK__ = { x: dx / d, y: dy / d, m: 0.73 }; await B.raf();
      }
    } finally { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }
    return { ok: why === 'arrived' || why === 'until', why, at: cell(), arrivedOn: P.arrivedOn || null, hits, trace: why === 'arrived' || why === 'until' ? [] : trace, struck: (S.struck || 0) - n0, lost: hp0 - window.__GAME_STATE__.player.state.hp, turns, bolts, sky, tier: Tm.tier, reach: Tm.reach, glowMs: Math.round(Tm.glow * S.ms) }; };
  const env = (goals, blind) => { const c = B.ctx(), S = c.state, lg = c.mod.logic, M = S.M, f = B.fdy(), g = new Set(goals.map(x => x.join(',')));
    return { period: M.period, tick: () => c.state.tick, walk: (x, y) => D.free(x * 48 + 24, y * 48 + 24 - f),
      safe: (x, y, t) => blind || !lg.striking(M, lg.groupAt(M, x, y), t), goal: (x, y) => g.has(x + ',' + y) }; };
  const group = () => { const c = B.ctx(), s = B.state(), P = c.state.P; return P && P.walk[s.cy * P.W + s.cx] && !P.haven[s.cy * P.W + s.cx] ? 0 : -1; };   // 0: on stone that can be struck
  window.__BM = { env, group, patchWalk, onScreen,
    onPatch: () => { const c = B.ctx(), S = c.state, s = B.state(); return !!S.pick && S.pick.safe.some(q => q[0] === s.cx && q[1] === s.cy); },
    struck: () => B.mstate().struck || 0,
    // walk (blind) onto terrace cell c and stand there until the bolt comes
    // (the bolt may come while she is still walking: where she stood is her last place before it)
    stand: async c => { const S = B.mstate(), n0 = S.struck || 0, hp0 = B.state().hp; let at = B.here(), on = true;
      const hit = () => (S.struck || 0) > n0;
      (async () => { while (on && !hit()) { at = B.here(); await B.raf(); } })();
      const g = await B.timedGo(env([c], true), { until: hit, maxMs: 30000 });
      await B.waitFor(hit, 12000); on = false; await B.wait(350);
      const s = B.state(); return { g: g.why, grp: group(), struck: (S.struck || 0) - n0, lost: hp0 - s.hp, max: s.maxHp, stood: at, now: [s.sx, s.sy], moved: Math.round(Math.hypot(s.sx - at[0], s.sy - at[1])), msg: s.msg, said: B.msgs().slice(-1)[0] || null }; } };
})()`;

(async () => {
  const R = new Run(ID, { bossId: BOSS, name: 'storm-terrace-' + TIER, extra: EXTRA });
  const allTurns = [], allBolts = [], allSky = [];
  try {
    if (!(await R.start())) throw new Error('could not enter');
    for (let f = 1; f <= FLOORS; f++) {
      const P = plan(ID, f), route = P.route; let s = await R.st();
      if (!R.rec(`f${f}: on the authored floor with the storm-terrace module`, s.map === ID && s.floor === f && s.w === P.width && s.h === P.height && s.d2.mechanic === 'storm-terrace' && s.d2.module, s)) break;
      const tm = await R.ev(() => { const S = window.__B.mstate(); return { mode: S.mode, tier: S.Tm && S.Tm.tier, reach: S.Tm && S.Tm.reach, glowMs: S.Tm && Math.round(S.Tm.glow * S.ms) }; });
      if (!R.rec(`f${f}: the patch storm plays at the ${TIER} tier (reach ${tm.reach} cells, warning ${tm.glowMs} ms)`, tm.mode === 'patch' && tm.tier === TIER, tm)) break;
      await R.shot(`f${f}-arrive`);
      const isT = c => P.rows[c[1]][c[0]] === 'z';
      const firstT = route.findIndex(isT);
      if (f === 1) {                                                            // struck twice: the rule in a box, then a floating number
        const c = route[firstT + 1] && isT(route[firstT + 1]) ? route[firstT + 1] : route[firstT];
        await R.ev(() => window.__B.clearMsgs());
        const m1 = await R.ev(c => window.__BM.stand(c), c); await R.shot('f1-struck'); await R.dismiss();
        R.rec('f1: standing on stone that is not a patch: the bolt costs a tenth of her HP, knocks her back about a tile and tells the rule in a box',
          m1.struck === 1 && m1.lost > 0 && m1.lost <= Math.ceil(m1.max * 0.1) && m1.moved >= 24 && m1.moved <= 80 && m1.msg === true && /lightning|bolt|struck|glow/i.test(m1.said || ''), m1);
        const m2 = await R.ev(c => window.__BM.stand(c), c); await R.shot('f1-struck-again');
        R.rec('f1: the second bolt shows no box, only the damage and the knock-back', m2.struck === 1 && m2.lost > 0 && m2.msg === false, m2);
        await R.dismiss();
      }
      if (f === 2) {                                                            // Save -> Continue out on the stone
        const g1 = await R.ev(() => window.__BM.patchWalk({ until: () => window.__BM.group() === 0 && window.__BM.onPatch() && window.__B.mstate().seq >= 3 && window.__B.mod().logic.pphase(window.__B.mstate().Tm, window.__B.mstate().tick).strike }));
        if (g1.trace && g1.trace.length) console.log('TRACE f2 save', JSON.stringify(g1.trace));
        const before = await R.st(), t0 = await R.ev(() => window.__B.mstate().tick);
        const rc = await R.saveContinue(); const after = await R.st(), clk0 = await R.ev(() => window.__B.mstate().clk0), savedClk = rc.saved.d2[`d2.${ID}.f2.clk`];
        const ms = await R.ev(() => window.__B.mstate().ms);
        R.rec('f2: Save -> Continue out on the stone puts her back on her cell with the storm\'s beat where it was',
          g1.ok && g1.struck === 0 && rc.ok && after.floor === 2 && Math.abs(after.cx - before.cx) <= 1 && Math.abs(after.cy - before.cy) <= 1 && typeof savedClk === 'number' && Math.abs(clk0 - savedClk) <= 300 && Math.abs(savedClk / ms - t0) < 3,
          { g1: { why: g1.why, struck: g1.struck, hits: g1.hits, arrivedOn: g1.arrivedOn, trace: g1.trace }, was: [before.cx, before.cy], at: [after.cx, after.cy], savedClk, clk0, tickAtSave: t0 });
        await R.shot('f2-resumed'); await R.dismiss();                              // the probe idles on the stone while the page settles: a bolt there is fair, and its box is not the crossing's
      }
      const hp0 = (await R.st()).hp;
      const run = R.ev(() => window.__BM.patchWalk({}));
      const g = await R.watch(run, [{ tag: `f${f}-glow`, when: () => { const S = window.__B.mstate(); return window.__BM.group() === 0 && S.seq >= 2 && window.__B.mod().logic.pphase(S.Tm, S.tick).u > S.Tm.calm + S.Tm.glow * 0.7 && !window.__B.mod().logic.pphase(S.Tm, S.tick).strike; } },
        { tag: `f${f}-strike`, when: () => { const S = window.__B.mstate(), ph = window.__B.mod().logic.pphase(S.Tm, S.tick); return window.__BM.group() === 0 && S.seq >= 3 && ph.strike && ph.u - S.Tm.calm - S.Tm.glow > 0.3; } }]);
      if (g.trace && g.trace.length) console.log('TRACE f' + f, JSON.stringify(g.trace));
      s = await R.st(); allTurns.push(...(g.turns || [])); allBolts.push(...(g.bolts || [])); allSky.push(...(g.sky || []));
      if (!R.rec(`f${f}: a child-paced robot walks patch to patch to the stairs without a hit (${(g.turns || []).length} turns, ${TIER})`, g.ok && g.why === 'arrived' && g.struck === 0 && s.hp === hp0, { why: g.why, at: g.at, struck: g.struck, hits: g.hits, arrivedOn: g.arrivedOn, trace: g.trace, hp: [hp0, s.hp], said: await R.ev(() => window.__B.msgs().slice(-2)) })) break;
      const minT = Math.min(...g.turns);
      R.rec(`f${f}: every turn strikes at least 70% of the walkable cells on her screen (min ${Math.round(minT * 100)}%)`, g.turns.length >= 3 && minT >= 0.7, g.turns);
      await R.shot(`f${f}-across`);
      if (f < FLOORS) { if (!(await R.stairs(P.assets.find(a => a.kind === 'stairsNext'), f + 1))) break; }
      else { const b = P.assets.find(a => a.kind === 'boss'); if (await R.boss(b, f)) {
          // the Sentinel is down: the storm is over on her floor, now and after a reload, and nothing pushes her off the way out
          const quiet = async (tag, secs) => { await R.dismiss(); await R.ev(() => window.__B.clearMsgs());
            const q = await R.ev(async ([bx, by, ms]) => { const B = window.__B, w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), P0 = B.mstate().P, lit = [];
              // the open stone nearest the way out (it was struck before the fight): she stands there, then beside the way out
              let c = null, bd = 1e9; for (let y = 0; y < P0.H; y++) for (let x = 0; x < P0.W; x++) { const i = y * P0.W + x, d = Math.abs(x - bx) + Math.abs(y - by); if (P0.walk[i] && !P0.haven[i] && d < bd) { bd = d; c = [x, y]; } }
              const g = await B.timedGo(window.__BM.env([c], true), { maxMs: 20000 }); const s0 = B.state(), n0 = B.mstate().struck || 0, k0 = B.mstate().strikes || 0, t0 = performance.now();
              while (performance.now() - t0 < ms) { const sp = B.mstate().spr; if (sp) for (const k of ['glow', 'wash', 'hit', 'sky']) for (const o of [].concat(sp[k] || [])) if (o.visible && o.alpha > 0.01) lit.push(k); await B.raf(); }
              const s1 = B.state(); return { go: g.why, stone: c, stood: [s0.cx, s0.cy], ended: [s1.cx, s1.cy], hp: [s0.hp, s1.hp], struck: (B.mstate().struck || 0) - n0, strikes: (B.mstate().strikes || 0) - k0, lit: lit.length, down: !!B.ctx().bossDown() }; }, [b.x, b.y, secs * 1000]);
            await R.shot('f6-' + tag.replace(/\W+/g, '-'));
            R.rec(`f6: ${tag}: ${secs} s on open stone near the way out: no glow, no strike, she stays where she is`, q.down && q.struck === 0 && q.strikes === 0 && q.lit === 0 && q.hp[0] === q.hp[1] && String(q.stood) === String(q.ended), q); };
          await quiet('after the boss', 15);
          const rc6 = await R.saveContinue(); R.rec('f6: Save -> Continue after the boss', rc6.ok, { ok: rc6.ok });
          await quiet('after the boss and a reload', 15);
          await R.exitByBossCell(b); } }
    }
    const many = allBolts.filter(n => n >= 4).length;
    R.rec(`more lightning: most strikes throw 4+ bolts spread over the struck stone (${many}/${allBolts.length}; mean ${(allBolts.reduce((a, b) => a + b, 0) / Math.max(1, allBolts.length)).toFixed(1)})`, allBolts.length > 10 && many >= allBolts.length * 0.8, allBolts);
    R.rec('more lightning: every strike flashes the screen (soft: at most 0.3)', allSky.length > 10 && allSky.every(a => a > 0.05 && a <= 0.3), allSky.map(a => +a.toFixed(2)));
  } catch (e) { R.rec('probe crashed', false, String(e && e.stack || e).slice(0, 600)); await R.shot('crash').catch(() => {}); }
  process.exit((await R.finish()) ? 1 : 0);
})();
