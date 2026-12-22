'use strict';
// Bandit Hideout: can a CHILD cut a trip wire? From about three tiles away she walks at an end peg with a child's thumb
// (the stick wanders by the profile's heading noise), keeps pushing for her reaction time + overshoot after the button
// shows, lets go, then taps the button if it is still there. Counts cut / tripped / no button, over both ends and both
// sides of every wire of each floor; the wire is re-armed between tries by the module's own reload (Save -> state), so
// only the approach is judged. Profiles are scripts/auto/feel/feel.cjs's (g1 700+200 ms, 20 deg; g3 500+150, 14; g6 350+100, 8).
//   NODE_PATH=... PROBE_URL=... PROBE_OUT=<dir> node scripts/acts/probe/mech/tripwires-kid.cjs [floors=2,3]
const { Run, L, manifest } = require('./_a-lib.cjs');
const ID = 'banditHideout', M = manifest(), floors = (process.argv[2] || '2,3').split(',').map(Number);
const PROF = { g1: { hold: 900, noise: 20 }, g3: { hold: 650, noise: 14 }, g6: { hold: 450, noise: 8 } };
(async () => {
  const R = new Run(ID, { name: 'tripwires-kid' }), tot = {};
  const o = await L.launch(); R.browser = o.browser; R.page = o.page; R.errors = o.errors;
  for (const f of floors) {
    const fl = M.floors[`${ID}-f${f}`], a = fl.land.fromPrev || fl.land.mouth;
    await L.bootSave(R.page, L.save({ mapId: ID, x: a.x, y: a.y, floor: f, flags: L.allFlags() })); await R.pilot(); await R.settle();
    for (const k of Object.keys(PROF)) { const t = tot[k] = tot[k] || { cut: 0, tripped: 0, nobutton: 0, spikes: 0, n: 0, why: [] };
      const r = await R.ev(async ([p, avoid]) => { const A = window.__A, c = A.ctx(), st = c.state, D = c.mod._debug, w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), out = [];
        for (const W of st.wires) for (const j of [0, 1]) for (const side of [-1, 1]) {
          for (const X of st.wires) X.live = X === W ? false : X.live;
          window.__GAME_STATE__.player.state.hp = window.__GAME_STATE__.player.state.maxHp;
          const al = D.pegAt(W, j) + (j ? -20 : 20), far = side * 140, S = W.vert ? [W.line + far, al] : [al, W.line + far], P = W.vert ? [W.line, D.pegAt(W, j)] : [D.pegAt(W, j), W.line];
          for (const X of st.wires) X.live = false;
          const g = A.plan({ soles: S, r: 40 }, { avoid }) ? await A.go({ soles: S, r: 40 }, { avoid }) : { ok: false }; await A.dismiss(); if (!g.ok) { out.push({ w: W.id, j, side, r: 'noway' }); continue; }
          W.live = true; const h0 = st.wireHits || 0, s0 = st.hits || 0; let seen = 0, n = 0, t0 = performance.now(), last = t0, off = 0;
          try { for (;;) { const now = performance.now(), dt = now - last; last = now; if (now - t0 > 5000 || w.showingMessage) break; if (A.prompt() === 'Cut trip wire' && !seen) seen = now; if (seen && now - seen > p.hold) break;
            off += (-off * 0.004 + (Math.random() - 0.5) * p.noise * 0.09) * dt; off = Math.max(-2 * p.noise, Math.min(2 * p.noise, off)); const s = A.state(), a = Math.atan2(P[1] - s.sy, P[0] - s.sx) + off * Math.PI / 180; window.__DQ_STICK__ = { x: Math.cos(a), y: Math.sin(a), m: 1 }; await A.raf(); n++; } } finally { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }
          await A.wait(250); const q = A.prompt(), s = A.state(); let r;
          if ((st.wireHits || 0) > h0) r = 'tripped'; else if ((st.hits || 0) > s0) r = 'spikes'; else if (q === 'Cut trip wire') { const e = document.getElementById('a1mInteract'); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await A.wait(200); r = W.live ? 'nobutton' : 'cut'; } else r = 'nobutton';
          await A.wait(600); await A.dismiss(); out.push({ w: W.id, j, side, r, seen: !!seen, at: [Math.round((W.vert ? s.sx : s.sy) - W.line), Math.round((W.vert ? s.sy : s.sx) - D.pegAt(W, j))] }); }
        return out; }, [PROF[k], (fl.mechanic.spikePatches || []).flat().map(c => c.join(','))]);
      for (const x of r) { if (x.r === 'noway') continue; t.n++; t[x.r]++; if (x.r !== 'cut') t.why.push([f, x.w, x.j, x.side, x.r, x.at]); } console.log(k, 'f' + f, JSON.stringify(r)); }
    await R.shot(`kid-f${f}`);
  }
  for (const k of Object.keys(tot)) R.rec(`${k}: walking at an end peg like a child, the wire gets cut (${tot[k].cut} of ${tot[k].n}; tripped ${tot[k].tripped})`, tot[k].cut / tot[k].n >= 0.8, tot[k]);
  process.exit((await R.finish()) ? 1 : 0);
})();
