'use strict';
// Bandit Hideout, trip wires and spike patches, played like a player: from the overworld mouth;
// on floor 1 she walks through a wire on purpose (Chris 2026-12-10: the line, a hit, a short stop,
// NO battle, the wire spent); on floor 2 she steps on a spike patch on purpose (a small hit, thrown
// back two tiles, the spikes stay up) and trips a wire on 3 HP (left on 1, never the last point);
// everywhere else she walks right up to an END peg of each wire in her way (soles within about
// half a tile of the peg, along and across; one step further out shows nothing) and cuts it, and
// walks round the patches; Save -> Continue on floor 3 with a wire cut; the Bandit Lord.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5202/ PROBE_OUT=<dir> \
//     flock /home/user/work/e2/heavy.lock.$((RANDOM%2)) node scripts/acts/probe/mech/tripwires-and-spikes.cjs
const fs = require('fs'), path = require('path');
const { Run } = require('./_a-lib.cjs');
const PLANS = process.env.D2_PLANS || '/home/user/work/plans/out';
const ID = 'banditHideout';
const plan = f => JSON.parse(fs.readFileSync(path.join(PLANS, `${ID}-f${f}.json`), 'utf8'));
const key = c => c.join(',');
// Walk her soles right up to an END peg of live wire `id` (Chris 2026-12-10: the button shows only within about half a
// tile of the peg, along and across), never through any live wire's band; `avoid`: sole cells to keep off (patches).
// Two stages, as a thumb does: the planner (a 12 px lattice) to within ~20 px of the spot (line +-19 px, 14 px in from
// the peg), then the stick straight at the spot until the button shows. Tries both ends and both sides.
// (The 2026-12-07 version aimed at whole cells beside the end; with the tighter zone a 12 px lattice can miss it.)
const toPeg = (R, id, avoid) => R.ev(async ([id, avoid]) => { const A = window.__A, D = A.ctx().mod._debug, st = A.mstate(), G = st.wires.find(x => x.id === id), w = window.__PHASER_GAME__.scene.getScene('WorldMapScene');
  const band = (sx, sy) => st.wires.some(W => W.live && (W.vert ? sy : sx) >= W.a0 - 6 && (W.vert ? sy : sx) < W.a1 + 6 && Math.abs((W.vert ? sx : sy) - W.line) <= D.BAND + 5);
  let last = { ok: false, why: 'no-plan' };
  for (const j of [0, 1]) for (const side of [-1, 1]) { const al = D.pegAt(G, j) + (j ? -14 : 14), off = side * 19, T = G.vert ? [G.line + off, al] : [al, G.line + off];
    const goal = { soles: T, r: 22, side: null }; if (!A.plan(goal, { avoid, avoidFn: band })) continue;
    const g = await A.go(goal, { avoid, avoidFn: band }); if (!g.ok || /message|scene/.test(g.why)) { last = { ok: false, j, side, why: g.why }; continue; }
    const t0 = performance.now(); try { while (performance.now() - t0 < 1500 && A.prompt() !== 'Cut trip wire') { const sx = w.hero.x, sy = w.hero.y + A.fdy(), dx = T[0] - sx, dy = T[1] - sy, d = Math.hypot(dx, dy); if (d < 2.5) break;
      window.__DQ_STICK__ = { x: dx / d, y: dy / d, m: Math.min(1, Math.max(0.35, d / 20)) }; await A.raf(); } } finally { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }
    await A.wait(120); const s = A.state(), z = D.pegZone(G, j, s.sx, s.sy); last = { ok: !!z && A.prompt() === 'Cut trip wire' && G.live, j, side, at: [Math.round(s.sx), Math.round(s.sy)], zone: z, prompt: A.prompt() };
    if (last.ok) return last; }
  return last; }, [id, avoid]);
// One step (a tile) further out from where she stands at a peg, across the wire else along it, away from it: no button there.
const stepOut = (R, id, j, side, avoid) => R.ev(async ([id, j, side, avoid]) => { const A = window.__A, D = A.ctx().mod._debug, st = A.mstate(), G = st.wires.find(x => x.id === id), s = A.state();
  const band = (sx, sy) => st.wires.some(W => W.live && (W.vert ? sy : sx) >= W.a0 - 6 && (W.vert ? sy : sx) < W.a1 + 6 && Math.abs((W.vert ? sx : sy) - W.line) <= D.BAND + 7);
  const across = G.vert ? [s.sx + side * 48, s.sy] : [s.sx, s.sy + side * 48], along = G.vert ? [s.sx, s.sy + (j ? -48 : 48)] : [s.sx + (j ? -48 : 48), s.sy];
  for (const p of [across, along]) { const goal = { soles: p, r: 10 }; if (!A.plan(goal, { avoid, avoidFn: band })) continue;
    const g = await A.go(goal, { avoid, avoidFn: band }); await A.wait(350); const s2 = A.state(), z = D.pegZone(G, j, s2.sx, s2.sy);
    return { ok: g.ok, prompt: A.prompt(), inZone: !!z, moved: Math.round(Math.hypot(s2.sx - s.sx, s2.sy - s.sy)), at: [Math.round(s2.sx), Math.round(s2.sy)] }; }
  return { ok: false, why: 'no spot a step out' }; }, [id, j, side, avoid]);

(async () => {
  const P1 = plan(1), N = P1.totalFloors, bossAsset = plan(N).assets.find(a => a.kind === 'boss');
  const R = new Run(ID, { bossId: bossAsset.id, name: 'tripwires-and-spikes' });
  try {
    if (!(await R.start())) throw new Error('could not enter');
    const page = R.page;
    const ms = () => R.ev(() => { const st = window.__A.mstate(); return { wires: st.wires.map(w => ({ id: w.id, live: w.live, cells: w.cells })), patches: st.patches.map(p => ({ id: p.id, up: !!p.up })), hits: st.hits || 0, wireHits: st.wireHits || 0, battles: st.battles || 0 }; });
    const hazards = async (P, { wires = true } = {}) => { const m = await ms(), av = []; for (const p of P.mechanic.spikePatches) for (const c of p) av.push(key(c));
      if (wires) for (const w of m.wires) if (w.live) for (const c of w.cells) av.push(key(c)); return av; };
    const patchesOnly = P => { const av = []; for (const p of P.mechanic.spikePatches) for (const c of p) av.push(key(c)); return av; };
    // walk to an end peg of wire w (both ends, both sides, up to 3 tries), check the button there and one step out, cut it
    const cutAt = async (P, w, f, tag) => { let g = { ok: false }; const hits0 = (await ms()).wireHits || 0;
      for (let k = 0; k < 3 && !g.ok; k++) { g = await toPeg(R, w.id, patchesOnly(P)); if (!g.ok) await R.dismiss(); }
      if (!g.ok) { R.rec(`f${f}: walked right up to an end peg of wire ${w.id}`, false, g); return { ok: false, g }; }
      await page.waitForTimeout(300); const p0 = await R.ev(() => window.__A.prompt()); if (tag) await R.shot(tag);
      let out = null; if (p0 === 'Cut trip wire' && !outDone[f]) { outDone[f] = true; out = await stepOut(R, w.id, g.j, g.side, patchesOnly(P));
        R.rec(`f${f}: one step (a tile) out from the peg of wire ${w.id} the button is gone`, out.ok && out.prompt === null && !out.inZone && out.moved >= 36, out);
        g = await toPeg(R, w.id, patchesOnly(P)); await page.waitForTimeout(300); }
      const v = await R.tapPrompt('Cut trip wire'); await page.waitForTimeout(300); await R.dismiss(); const m2 = await ms(), fl = await R.ev(() => window.__A.flags());
      const ok = p0 === 'Cut trip wire' && v === 'Cut trip wire' && !m2.wires.find(x => x.id === w.id).live && fl[`d2.${ID}.f${f}.wire${w.id}.cut`] === true && (m2.wireHits || 0) === hits0;
      R.rec(`f${f}: right at an end peg of wire ${w.id} (soles ${JSON.stringify(g.at)}) the button reads "Cut trip wire"; cut, it is gone for good`, ok, { p0, v, g });
      return { ok, g }; };
    const outDone = {};
    // to the goal like a careful player: round the patches, and every wire in the way is cut at its end peg
    const careful = async (P, goal, f) => { let cut = 0;
      for (let guard = 0; guard < 12; guard++) { const av = await hazards(P);
        const can = await R.ev(([g, a]) => !!window.__A.plan(g, { avoid: a }), [goal, av]);
        if (can) { const g = await R.go(goal, { avoid: av }); return { ok: g.ok, cut, g }; }
        const m = await ms(); let did = false;
        for (const w of m.wires.filter(x => x.live)) { const r = await cutAt(P, w, f, cut ? null : `f${f}-cut-prompt`); if (r.ok) { cut++; did = true; break; } }
        if (!did) return { ok: false, cut, why: 'no wire could be reached' }; }
      return { ok: false, cut, why: 'guard' }; };
    let saved = false;
    for (let f = 1; f <= N; f++) {
      const P = plan(f), M = P.mechanic; let s = await R.st(), m0 = await ms();
      const legacy = await R.ev(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return { lord: !!(w._banditLordSprite && w._banditLordSprite.visible), tw: (w.tripwirePositions && (w.tripwirePositions.size || w.tripwirePositions.length)) || 0 }; });
      if (!R.rec(`f${f}: on the authored floor with the tripwires-and-spikes module (${M.wires.length} wires, ${M.spikePatches.length} patches); the bundle's own bandit marker is hidden`,
        s.map === ID && s.floor === f && s.w === P.width && s.d2.mechanic === 'tripwires-and-spikes' && s.d2.module && m0.wires.length === M.wires.length && m0.patches.length === M.spikePatches.length && !legacy.lord, { s: [s.x, s.y], legacy })) break;
      await R.shot(`f${f}-arrive`);
      if (f === 1) {                                                         // tripped on purpose
        const w = M.wires[0], c = w.cells[w.cells.length >> 1], vert = w.cells.every(q => q[0] === c[0]);
        const g0 = await R.go({ beside: c, reach: 100 }, { avoid: await hazards(P) }); await page.waitForTimeout(3400); await R.shot('f1-wire-glint');
        const s0 = await R.st(), side = vert ? Math.sign(c[0] * 48 + 24 - s0.sx) : Math.sign(c[1] * 48 + 24 - s0.sy), beyond = vert ? [c[0] + side * 2, c[1]] : [c[0], c[1] + side * 2];
        const hp0 = (await R.st()).hp, maxHp = await R.ev(() => { const p = window.__GAME_STATE__.player; return p.totalMaxHp || p.state.maxHp; });
        await R.ev(() => window.__A.clearMsgs()); const g = await R.go({ cell: beyond, grow: 0 }, { avoid: await hazards(P, { wires: false }) }); await page.waitForTimeout(250);
        const msg = await R.ev(() => window.__A.msgs().slice(-1)[0] || ''); await R.shot('f1-tripped'); const hp1 = (await R.st()).hp;
        let battle = false; for (let k = 0; k < 16; k++) { await page.waitForTimeout(200); if (k === 3) await R.dismiss(); battle = battle || await R.ev(() => window.__PHASER_GAME__.scene.isActive('BattleScene')); }
        if (battle) { await R.fight(); await page.waitForTimeout(900); await R.pilot(); } await R.dismiss();
        const m1 = await ms(), fl = await R.ev(() => window.__A.flags());
        R.rec('f1: walking through a live wire: the line, a hit of about 12% max HP, NO battle, the wire is spent (Chris 2026-12-10)', /tripped a wire/.test(msg) && !/bandit/i.test(msg) && m1.wireHits === 1 && !battle && hp0 - hp1 === Math.max(1, Math.floor(maxHp * 0.12)) && !m1.wires[0].live && fl[`d2.${ID}.f1.wire${w.id}.spent`] === true && !m1.battles, { g0, g, msg, hp: [hp0, hp1, maxHp], battle });
      }
      if (f === 2) {                                                         // spikes on purpose
        const p = M.spikePatches[0], xs = p.map(c => c[0]), ys = p.map(c => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
        const near = await R.go({ beside: [x0, y0], reach: 70 }, { avoid: await hazards(P) }); await R.shot('f2-spike-patch-hidden');
        const hp0 = (await R.st()).hp, s0 = await R.st(); await R.ev(() => window.__A.clearMsgs());
        await R.go({ soles: [(x0 + 1) * 48, (y0 + 1) * 48], r: 30 }, { avoid: await hazards(P).then(a => a.filter(k => !p.some(c => key(c) === k))) }); await page.waitForTimeout(900);
        const msg = await R.ev(() => window.__A.msgs().slice(-1)[0] || ''); await R.shot('f2-spikes-sprung'); await R.dismiss(); await page.waitForTimeout(300);
        const s1 = await R.st(), m1 = await ms(), fl = await R.ev(() => window.__A.flags());
        const dx = Math.max(x0 * 48 - s1.sx, s1.sx - (x0 + 2) * 48, 0), dy = Math.max(y0 * 48 - s1.sy, s1.sy - (y0 + 2) * 48, 0), back = Math.max(dx, dy);
        const spikeOk = R.rec('f2: stepping on a spike patch: a small hit, thrown back about two tiles, the spikes stay up (flag kept)', m1.hits === 1 && s1.hp < hp0 && s1.hp > hp0 * 0.85 && back >= 60 && back <= 110 && m1.patches[0].up && fl[`d2.${ID}.f2.spike0.sprung`] === true && /Spikes/.test(msg), { near, hp: [hp0, s1.hp], back, msg }); void spikeOk;
        // a wire tripped on 3 HP leaves her on 1 (never the last point) and starts no fight
        { const w = M.wires[M.wires.length - 1], c = w.cells[w.cells.length >> 1], vert = w.cells.every(q => q[0] === c[0]);
        const g0 = await R.go({ beside: c, reach: 100 }, { avoid: await hazards(P) }); const s0 = await R.st(), side = vert ? Math.sign(c[0] * 48 + 24 - s0.sx) : Math.sign(c[1] * 48 + 24 - s0.sy), beyond = vert ? [c[0] + side * 2, c[1]] : [c[0], c[1] + side * 2];
        const full = await R.ev(() => { const s = window.__GAME_STATE__.player.state, h = s.hp; s.hp = 3; return h; });
        const g = await R.go({ cell: beyond, grow: 0 }, { avoid: await hazards(P, { wires: false }) }); await page.waitForTimeout(250); const hpLow = (await R.st()).hp;
        let battle = false; for (let k = 0; k < 12; k++) { await page.waitForTimeout(200); if (k === 3) await R.dismiss(); battle = battle || await R.ev(() => window.__PHASER_GAME__.scene.isActive('BattleScene')); }
        if (battle) { await R.fight(); await page.waitForTimeout(900); await R.pilot(); } await R.dismiss();
        await R.ev((h) => { window.__GAME_STATE__.player.state.hp = h; }, full); const m2 = await ms();
        R.rec('f2: a wire tripped on 3 HP leaves her on 1 HP (never the last point), no battle, the wire is spent', hpLow === 1 && !battle && !m2.wires.find(x => x.id === w.id).live, { g0, g, hpLow, battle }); }
      }
      const stairs = P.assets.find(a => a.kind === 'stairsNext'), target = stairs || bossAsset, h0 = (await ms());
      if (f === 3 && !saved) { saved = true; const av = await hazards(P), w = (await ms()).wires.find(x => x.live);
        if (w) { const c = w.cells[w.cells.length >> 1]; let cutOk = false;
          for (const w2 of (await ms()).wires.filter(x => x.live)) { cutOk = (await cutAt(P, w2, f, null)).ok; if (cutOk) break; }
          const b = await ms(), s0 = await R.st(), rc = await R.saveContinue(), a = await ms(), s1 = await R.st();
          R.rec('f3: Save -> Continue with one wire cut keeps it cut, the others live, her cell the same', cutOk && rc.ok && s1.floor === 3 && JSON.stringify(a.wires.map(x => x.live)) === JSON.stringify(b.wires.map(x => x.live)) && a.wires.some(x => !x.live) && Math.abs(s1.x - s0.x) <= 1 && Math.abs(s1.y - s0.y) <= 1, { d2: rc.saved.d2, wires: a.wires.map(x => x.live) });
          await R.shot('f3-resumed'); } }
      const r = await careful(P, { beside: [target.x, target.y], reach: 40 }, f), h1 = await ms();
      if (!R.rec(`f${f}: to the ${stairs ? 'stairs' : 'boss'} like a careful player: ${r.cut} wire(s) cut on the way, no ambush, no spikes`, r.ok && h1.hits === h0.hits && h1.battles === h0.battles, r)) { await R.shot(`f${f}-fail`); break; }
      await R.shot(`f${f}-through`);
      if (stairs) { if (!(await R.stairs(stairs, f + 1, { avoid: await hazards(P) }))) break; }
      else if (await R.boss(bossAsset, f, { avoid: await hazards(P) })) await R.exitByBossCell(bossAsset);
    }
  } catch (e) { R.rec('probe crashed', false, String(e && e.stack || e).slice(0, 600)); await R.shot('crash').catch(() => {}); }
  process.exit((await R.finish()) ? 1 : 0);
})();
