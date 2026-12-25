'use strict';
// Unit tests of the MECH-B mechanic modules against every floor's plan JSON (no browser).
//   node scripts/acts/probe/mech/_b-unit.cjs [mechanic-id ...]      exit 1 on any FAIL
const fs = require('fs'), path = require('path');
const U = require('./_b-unit-lib.cjs');
let pass = 0, fail = 0;
const ok = (name, cond, note) => { if (cond) pass++; else { fail++; console.log(`[FAIL] ${name}${note !== undefined ? ' -- ' + (typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 500) : ''}`); } return !!cond; };
const T = {};

// ---- kit: the string table --------------------------------------------------------------------
T['kit'] = () => {
  const H = U.load('crust-bridges'), S = H.kit.STR;
  const kanji = /[一-鿿]/, kana = /[぀-ヿ]/;
  for (const k in S) {
    const r = S[k];
    ok(`string ${k}: en, ja, jaKanji all present`, !!(r.en && r.ja && r.jaKanji), r);
    ok(`string ${k}: ja is kana only`, !kanji.test(r.ja), r.ja);
    ok(`string ${k}: en has no kana`, !kana.test(r.en) && !kanji.test(r.en));
    const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
    ok(`string ${k}: same placeholders in all three`, vars(r.en) === vars(r.ja) && vars(r.en) === vars(r.jaKanji));
    ok(`string ${k}: same number of lines in ja and jaKanji`, r.ja.split('\n').length === r.jaKanji.split('\n').length);
  }
  H.state.locale = 'ja'; ok('text(): kana by default in Japanese', H.kit.text('d2.forge.verb.turn') === 'まわす');
  H.state.kanjiMode = true; ok('text(): kanji in kanji mode', H.kit.text('d2.forge.verb.turn') === '回す');
  H.state.locale = 'en'; ok('text(): placeholder filled', H.kit.text('d2.hp.lost', { n: 7 }) === '-7 HP');
  const c = H.ctxFor('magmaTunnels-f1'); H.kit.quiet(H.scene);
  ok('quiet(): the bundle hunter, portals and wind are off', !H.scene.mazeHunterEnabled && !H.scene.shadowPortalEnabled && !H.scene.windTowerEnabled && H.scene.portalPairs.length === 0);
  H.state.hp = 100; const d = H.kit.hurt(c, 0.1); ok('hurt(): a tenth of full HP', d === 10 && H.state.hp === 90);
  H.state.hp = 3; H.kit.hurt(c, 0.1); ok('hurt(): never below 1 HP', H.state.hp === 1);
  let t = H.kit.clock(c, 0, 32, 185); ok('clock starts at 0', t === 0);
  for (let i = 0; i < 100; i++) t = H.kit.clock(c, 37, 32, 185);
  ok('clock advances in plan ticks', Math.abs(t - 20) < 0.01, t);
  const c2 = H.ctxFor('magmaTunnels-f1'); ok('clock phase survives a new visit (flag)', Math.abs(H.kit.clock(c2, 0, 32, 185) - 20) < 0.01);
};

// ---- crust-bridges ------------------------------------------------------------------------------
T['crust-bridges'] = () => {
  for (const fid of U.floorsOf('magmaTunnels')) {
    const H = U.load('crust-bridges'), c = H.ctxFor(fid), M = H.mod, P = c.mechanic.params, bs = c.mechanic.bridges;
    M.load(c); const L = M.logic.layout(c);
    ok(`${fid}: every bridge laid out`, L.length === bs.length && L.length > 0);
    for (const l of L) {
      const b = l.b; let crust = 0, warn = 0, molten = 0;
      for (let t = 0; t < b.period; t++) { const p = M.logic.phaseOf(b, t); if (p === 'crust') crust++; else if (p === 'warn') warn++; else molten++;
        if ((p === 'molten') !== (((t - b.phase) % b.period + b.period) % b.period >= b.crust)) fail++; }
      ok(`${fid} bridge ${b.id}: crust/warn/molten ticks as planned`, crust + warn === b.crust && warn === b.warn && molten === b.period - b.crust, { crust, warn, molten });
      ok(`${fid} bridge ${b.id}: both banks are floor`, l.ends.every(e => U.WALK.includes(c.terrain(Math.floor(e[0] / 48), Math.floor(e[1] / 48)))), l.ends);
      // walk the middle line bank to bank at every tick: open exactly while not molten
      const mid = b.cells[Math.floor(b.cells.length / 2)];
      for (let t = 0; t < b.period; t++) {
        c.state.clk = t * c.state.ms + 1; H.standCell(c, mid[0] + 40, mid[1] + 40); M.tick(c, 0);
        const fr = M.free(c, mid[0] * 48 + 24, mid[1] * 48 + 24, mid[0], mid[1]), want = M.logic.phaseOf(b, t) !== 'molten';
        if (fr !== want) { ok(`${fid} bridge ${b.id}: free() follows the beat at tick ${t}`, false, { fr, want }); break; }
      }
      // the rim of the strip is never open; the bank reach is open only while crusted
      const side = l.horiz ? [l.px[0] + 24, l.px[1] + 3] : [l.px[0] + 3, l.px[1] + 24];
      c.state.clk = (b.phase % b.period) * c.state.ms + 1; M.tick(c, 0);
      ok(`${fid} bridge ${b.id}: rim closed while crusted`, M.free(c, side[0], side[1]) === false);
      const reach = l.horiz ? [l.px[0] - 10, (l.px[1] + l.px[3]) / 2] : [(l.px[0] + l.px[2]) / 2, l.px[1] - 10];
      ok(`${fid} bridge ${b.id}: bank reach open while crusted`, M.free(c, reach[0], reach[1]) === true);
      c.state.clk = ((b.phase + b.crust) % b.period) * c.state.ms + 1; M.tick(c, 0);
      ok(`${fid} bridge ${b.id}: bank reach left to the mask while molten`, M.free(c, reach[0], reach[1]) === undefined);
    }
    // caught: stand on the bank, walk on while crusted, stay until it melts
    const l = L[0], b = l.b, bank = l.ends[0], mid = [(l.px[0] + l.px[2]) / 2, (l.px[1] + l.px[3]) / 2];
    c.state.clk = (b.phase % b.period) * c.state.ms + 1; H.stand(c, bank[0], bank[1]); M.tick(c, 0);
    H.stand(c, mid[0], mid[1]); M.tick(c, 0); const hp0 = H.state.hp;
    ok(`${fid}: standing on crust costs nothing`, H.state.hp === hp0 && H.said.length === 0);
    ok(`${fid}: no encounter roll on a crossing`, M.step(c, 0, 0, 0, 0) === false);
    c.state.clk = ((b.phase + b.crust) % b.period) * c.state.ms + 1; M.tick(c, 0);
    const s = H.kit.soles(c);
    ok(`${fid}: caught when it melts -> small damage and back on the bank she came from`, H.state.hp === hp0 - 10 && Math.abs(s.x - bank[0]) < 1 && Math.abs(s.y - bank[1]) < 1 && H.said.length === 1, { hp: H.state.hp, s, bank });
    H.stand(c, mid[0], mid[1]); M.tick(c, 0);
    ok(`${fid}: second burn is a float text, not another message box`, H.said.length === 1 && H.state.hp === hp0 - 20);
    ok(`${fid}: clock phase is in the flags`, typeof H.state.storyFlags[c.flagKey('clk')] === 'number');
  }
};


// ---- the one-time rule lines ----------------------------------------------------------------------
T['hint-once'] = () => {
  for (const [mech, fid1, fid2, key, re] of [['lava-channels', 'volcanicForge-f1', 'volcanicForge-f2', 'd2.hint.forge', /pull the lever/], ['drifting-blocks', 'voidRift-f1', 'voidRift-f2', 'd2.hint.blocks', /carry you across/]]) {
    const H = U.load(mech), M = H.mod, run = fid => { const c = H.ctxFor(fid); delete H.state.storyFlags['d2.told.' + key]; H.said.length = 0; M.load(c); return c; };
    let c = run(fid2); for (let i = 0; i < 100; i++) M.tick(c, 16); ok(`${mech}: no rule line on floor 2`, H.said.length === 0, H.said);
    c = run(fid1); for (let i = 0; i < 200; i++) M.tick(c, 16); ok(`${mech}: the rule is said once on floor 1`, H.said.length === 1 && re.test(H.said[0]), H.said);
    c = H.ctxFor(fid1); H.said.length = 0; M.load(c); for (let i = 0; i < 100; i++) M.tick(c, 16); ok(`${mech}: and not again on the next visit`, H.said.length === 0, H.said); }
};
// ---- lava-channels ------------------------------------------------------------------------------
T['lava-channels'] = () => {
  let mirrored = 0, hallsN = 0;
  for (const fid of U.floorsOf('volcanicForge')) {
    const H = U.load('lava-channels'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic;
    M.load(c); const S = c.state, md = S.M;
    ok(`${fid}: every plan hall modelled`, md.order.length === c.mechanic.halls.length && md.order.length > 0);
    for (const hp of c.mechanic.halls) {
      const h = md.halls[hp.hall]; hallsN++;
      ok(`${fid} ${hp.hall}: tiles, turntables, molds, lever and furnace as planned`, h.list.length === hp.tiles.length && h.turn.length === hp.turntables && h.molds.length === hp.molds.length && !!h.lever && !!h.furnace && !!h.source, { tiles: h.list.length, turn: h.turn.length });
      ok(`${fid} ${hp.hall}: the lever stands on floor, the furnace in the wall above the first trough`, c.terrain(h.lever.x, h.lever.y) === '.' && c.terrain(h.furnace.x, h.furnace.y) === '#' && h.source.y === h.furnace.y + 1);
      const f0 = Lg.flow(h);
      ok(`${fid} ${hp.hall}: as found, the iron does not reach the exit mold`, !f0.molds.some(m => m.mold.id === 'exit'));
      const mask = l => l.reduce((a, d) => a | (1 << 'NESW'.indexOf(d)), 0);
      // the plan's solved rotation: turnsClockwise in the hall's own frame (a mirrored hall turns the other way round on screen)
      const need = [t => t.asset.turnsClockwise, t => (4 - t.asset.turnsClockwise) % 4].map(fn => h.turn.every(t => { const r = t.rot; t.rot = fn(t); const k = Lg.openOf(t) === mask(t.asset.solvedOpen); t.rot = r; return k; }));
      ok(`${fid} ${hp.hall}: the plan's solved openings are reachable by clockwise taps`, need[0] || need[1], h.turn.map(t => [t.asset.open, t.asset.solvedOpen, t.asset.turnsClockwise]));
      if (!need[0]) mirrored++;
      const ex = Lg.solve(h, ['exit']), ids = h.molds.map(m => m.id), all = Lg.solve(h, ids);
      ok(`${fid} ${hp.hall}: exit mold solvable, every mold solvable`, !!ex && !!all && ex.taps >= 1, { ex, all });
      if (need[0]) ok(`${fid} ${hp.hall}: fewest taps equal the plan's turnsToExit`, ex.taps === hp.turnsToExit, { mine: ex.taps, plan: hp.turnsToExit });
      // play it: walk onto each turntable of the plan, tap Turn, then the lever
      const mold = h.molds.find(m => m.id === 'exit'), zc = [(mold.zone[0] + mold.zone[2]) / 2, (mold.zone[1] + mold.zone[3]) / 2];
      ok(`${fid} ${hp.hall}: the mold is not walkable before the pour`, M.free(c, zc[0], zc[1]) === undefined);
      H.stand(c, h.lever.x * 48 + 24 + 40, h.lever.y * 48 + 24);
      let it = M.interact(c, H.hero.x, H.hero.y + 31, null);
      ok(`${fid} ${hp.hall}: beside the lever the pill says Pull`, !!it && it.verb === 'Pull', it && it.verb);
      it.act(); for (let i = 0; i < 400; i++) M.tick(c, 16);
      ok(`${fid} ${hp.hall}: a pour before the turntables are set leaves the exit mold empty: no bridge, no flag, no penalty`, !mold.cast && !H.state.storyFlags[c.flagKey('mold.' + h.id + '.exit')] && c.state.anim === null && H.state.hp === 100);
      ok(`${fid} ${hp.hall}: ... and says so (pooled, or the treasure mold it did reach)`, (f0.molds.length ? /bridge/ : /pools/).test(H.said[H.said.length - 1]), H.said.slice(-1));
      for (const st of all.plan) { const t = h.turn[st.i];
        H.stand(c, (t.x + 1) * 48, (t.y + 1) * 48);
        for (let k = 0; k < st.taps; k++) { it = M.interact(c, H.hero.x, H.hero.y + 31, null); if (!it || it.verb !== 'Turn') { ok(`${fid} ${hp.hall}: on a turntable the pill says Turn`, false, it); break; } it.act(); H.flushTweens(); } }
      ok(`${fid} ${hp.hall}: lever is solid`, M.free(c, h.lever.x * 48 + 24, h.lever.y * 48 + 24) === false);
      H.stand(c, h.lever.x * 48 + 24, h.lever.y * 48 + 24 + 44); it = M.interact(c, H.hero.x, H.hero.y + 31, null); it.act();
      ok(`${fid} ${hp.hall}: no turning during a pour`, M.interact(c, H.hero.x, H.hero.y + 31, null) === undefined);
      for (let i = 0; i < 400; i++) M.tick(c, 16);
      ok(`${fid} ${hp.hall}: joined troughs fill every mold: bridges cast, flags set, walkable`, h.molds.every(m => m.cast && H.state.storyFlags[c.flagKey('mold.' + h.id + '.' + m.id)] === true) && M.free(c, zc[0], zc[1]) === true && /bridge/.test(H.said[H.said.length - 1]), H.said);
      ok(`${fid} ${hp.hall}: the bridge's rim stays closed to the mask`, M.free(c, mold.horiz ? zc[0] : mold.px[0] + 3, mold.horiz ? mold.px[1] + 3 : zc[1]) === undefined);
    }
    // Save -> Continue: a new visit reads rotations and bridges back from the flags
    const c2 = H.ctxFor(fid); M.load(c2);
    ok(`${fid}: rotations and bridges survive a new visit`, c2.state.M.order.every(k => { const a = c2.state.M.halls[k], b = md.halls[k]; return a.turn.every((t, i) => t.rot === b.turn[i].rot) && a.molds.every(m => m.cast); }));
    const anyHall = c2.state.M.halls[c2.state.M.order[0]];
    H.stand(c2, anyHall.lever.x * 48 + 24 + 40, anyHall.lever.y * 48 + 24); M.interact(c2, H.hero.x, H.hero.y + 31, null).act(); for (let i = 0; i < 400; i++) M.tick(c2, 16);
    ok(`${fid}: pouring again into cast bridges changes nothing`, /already/.test(H.said[H.said.length - 1]));
  }
  console.log(`  lava-channels: ${hallsN} halls, ${mirrored} mirrored (clockwise on screen = the plan's counter-clockwise)`);
};


// ---- guard-lanterns -----------------------------------------------------------------------------
// The plan's lit cells (localStorage 'qok-guard-cones' = '0', the kill switch of the 10 Dec vision cones below).
T['guard-lanterns'] = () => {
  for (const fid of U.floorsOf('demonBarracks')) {
    const H = U.load('guard-lanterns'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic;
    H.win.localStorage = { getItem: k => (k === 'qok-guard-cones' ? '0' : null) };
    M.load(c); const S = c.state, md = S.M, P = c.mechanic.params.periodTicks;
    ok(`${fid}: the switch at '0' plays the plan's lit cells`, !md.cones);
    const assets = c.plan.mech.filter(a => a.kind === 'guard');
    ok(`${fid}: every guard modelled, period ${P}`, md.guards.length === assets.length && md.guards.length > 0 && md.period === P);
    for (const g of md.guards) {
      const a = g.asset, s0 = g.seq[0];
      ok(`${fid} guard ${g.id}: beat is ${P} ticks and starts on the plan's cell and facing`, g.seq.length === P && s0[0] === a.x && s0[1] === a.y && s0[2] === a.facing[0] && s0[3] === a.facing[1], { s0, a: [a.x, a.y, a.facing] });
      ok(`${fid} guard ${g.id}: never steps more than one tile a tick, only on floor, and the beat closes`, g.seq.every((p, i) => { const q = g.seq[(i + 1) % P]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) <= 1 && c.terrain(p[0], p[1]) === '.'; }));
      ok(`${fid} guard ${g.id}: visits every waypoint`, a.waypoints.every(w => g.seq.some(p => p[0] === w[0] && p[1] === w[1])));
    }
    const ever = new Set();
    for (let t = 0; t < P; t++) for (const g of md.guards) for (const k in Lg.litBy(c, md, g, t)) ever.add(k);
    // the narrow floors (22 Dec) are planned against the vision cones: they name everSeen, not everLit (guard-cones checks it)
    const zl = c.plan.zones.find(z => z.kind === 'everLit'), zone = zl ? new Set(zl.cells.map(q => q.join(','))) : ever;
    if (!zl) ok(`${fid}: a floor without an everLit zone names what the cones see instead (everSeen)`, !!c.plan.zones.find(z => z.kind === 'everSeen'));
    const miss = [...zone].filter(k => !ever.has(k)), extra = [...ever].filter(k => !zone.has(k));
    ok(`${fid}: the cells ever lit are exactly the plan's everLit zone (${zone.size} cells)`, miss.length === 0 && extra.length === 0, { miss: miss.slice(0, 5), extra: extra.slice(0, 5) });
    // a dark cell is never seen; a lit one starts a battle and removes that guard for good
    const dark = c.rawPlan.route.find(q => !zone.has(q.join(',')));
    let seenDark = false; for (let t = 0; t < P; t++) if (Lg.seenBy(c, md, t, dark[0], dark[1]).length) seenDark = true;
    ok(`${fid}: a cell outside the light is never seen`, !seenDark);
    const g0 = md.guards[0], cell = Object.keys(Lg.litBy(c, md, g0, 7)).find(k => { const q = k.split(',').map(Number); return Math.max(Math.abs(q[0] - g0.seq[7][0]), Math.abs(q[1] - g0.seq[7][1])) >= 3; }).split(',').map(Number);
    c.state.clk = 7 * c.state.ms + 1; H.standCell(c, dark[0], dark[1]); c.state.grace = 0; M.tick(c, 0);
    ok(`${fid}: standing in the dark starts nothing`, H.battles.length === 0 && H.said.length === 0);
    H.standCell(c, cell[0], cell[1]); M.tick(c, 0);
    ok(`${fid}: standing in a lantern cone: she is held and told`, H.scene.isMoving === true && H.said.length === 1 && H.battles.length === 0, H.said);
    M.tick(c, 16); H.runTimers(700);
    ok(`${fid}: ... then the battle starts through the game's own startBattle, against a demon of this zone`, H.battles.length === 1 && H.battles[0].id === 'demon' && H.scene.currentEncounterZone === 'demons-threshold', H.battles);
    ok(`${fid}: that guard is gone afterwards (flag)`, g0.gone && H.state.storyFlags[c.flagKey('gone.' + g0.id)] === true);
    H.scene.isMoving = false; c.state.grace = 0; c.state.clk = 7 * c.state.ms + 1;
    const others = Lg.seenBy(c, md, 7, cell[0], cell[1]);
    M.tick(c, 0);
    ok(`${fid}: its light is out: the same cell at the same tick is safe (unless another guard lights it)`, others.length > 0 || H.battles.length === 1);
    const c2 = H.ctxFor(fid); M.load(c2);
    ok(`${fid}: the guard stays gone on a new visit`, c2.state.M.guards[0].gone === true && c2.state.M.guards.filter(g => g.gone).length === md.guards.filter(g => g.gone).length);
  }
};


// ---- guard-lanterns: the vision cone (owner, 10 Dec 2026: "The field should represent the enemies visual field.") ----
// The light is each guard's field of view: from its eyes along its facing, out to the range, cut by walls and pillars,
// turning with it; one polygon, drawn and tested (her soles inside it = seen).
T['guard-cones'] = () => {
  let coneHidden = 0;
  for (const fid of U.floorsOf('demonBarracks')) {
    const H = U.load('guard-lanterns'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic;
    M.load(c); const S = c.state, md = S.M, P = c.mechanic.params.periodTicks, prm = c.mechanic.params;
    if (!ok(`${fid}: the vision cone is the default`, md.cones === true && Lg.conesOn && Lg.conesOn() === true, { cones: md.cones })) continue;
    const solid = (x, y) => { const ch = c.terrain(Math.floor(x / 48), Math.floor(y / 48)); return ch === '#' || ch === 'p'; };
    let far = 0, through = 0, wide = 0, n = 0, aimBad = 0, turns = 0, turnBad = 0;
    for (const g of md.guards) for (let t = 0; t < P; t += 0.5) {
      const poly = Lg.visionPoly(c, md, g, t), [ex, ey, ang] = poly.eye; n++;
      if (Number.isInteger(t)) { const q = g.seq[t]; if (Math.abs(Math.cos(ang) - q[2]) > 1e-6 || Math.abs(Math.sin(ang) - q[3]) > 1e-6) aimBad++; }
      for (const [x, y] of poly) { const L = Math.hypot(x - ex, y - ey); if (L > md.Rpx + 1e-6) far++;
        for (let d = 2; d < L - 0.5; d += 2) if (solid(ex + (x - ex) * d / L, ey + (y - ey) * d / L)) { through++; break; }
        let da = Math.atan2(y - ey, x - ex) - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) > md.half + 1e-6 && L > md.ring + 1e-6) wide++; }
      const a = Math.floor(t), q0 = g.seq[a % P], q1 = g.seq[(a + 1) % P];
      if (t !== a && (q0[2] !== q1[2] || q0[3] !== q1[3])) { turns++; const a0 = Math.atan2(q0[3], q0[2]), a1 = Math.atan2(q1[3], q1[2]);
        const off = v => { let d = v; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
        if (!(off(ang - a0) > 0.2 && off(ang - a1) > 0.2)) turnBad++; }
    }
    ok(`${fid}: the cone reaches the plan's range (+half a cell) and no further (${n} cones)`, far === 0 && Math.abs(md.Rpx - (prm.coneRangeTiles + 0.5) * 48) < 1e-9);
    ok(`${fid}: no wall or pillar lies between the eyes and any edge of the cone (rays stop at walls)`, through === 0, { through });
    ok(`${fid}: the cone is only as wide as the plan's half angle (${prm.coneHalfAngleDeg} deg); behind it only the small ring`, wide === 0, { wide });
    ok(`${fid}: on each tick the cone looks the way the guard walks`, aimBad === 0, { aimBad });
    ok(`${fid}: the cone turns with the guard (between two facings it looks in between: ${turns} turns)`, turns > 0 && turnBad === 0, { turns, turnBad });
    // the drawn polygon is the trigger: just inside the drawn edge she is seen, just outside it she is not
    const g0 = md.guards[0], tt = 7.5; S.clk = tt * S.ms; S.grace = 0;
    const far0 = Lg.visionPoly(c, md, g0, tt), [ex, ey, ang] = far0.eye;
    let inPt = null; for (let d = 140; d > 60 && !inPt; d -= 4) { const x = ex + Math.cos(ang) * d, y = ey + Math.sin(ang) * d; if (Lg.inPoly(far0, x, y) && !solid(x, y)) inPt = [x, y]; }
    let outPt = null; for (let k = 0; k < far0.length && !outPt; k++) { const [x, y] = far0[k], L = Math.hypot(x - ex, y - ey); if (L < md.Rpx - 30 && L > md.ring + 10) { const px = ex + (x - ex) * (L + 6) / L, py = ey + (y - ey) * (L + 6) / L; if (!solid(px, py) && !Lg.inPoly(far0, px, py)) outPt = [px, py]; } }
    if (!outPt) { const x = ex - Math.cos(ang) * (md.ring + 8), y = ey - Math.sin(ang) * (md.ring + 8); if (!solid(x, y)) outPt = [x, y]; }
    H.stand(c, outPt[0], outPt[1]); M.tick(c, 0);
    const drawn = S.vis && S.vis[g0.id];
    ok(`${fid}: just outside the drawn edge (or behind its back, past the ring): not seen`, !!drawn && !Lg.inPoly(drawn, outPt[0], outPt[1]) && H.said.length === 0 && !S.busy, { outPt });
    H.stand(c, inPt[0], inPt[1]); M.tick(c, 0);
    ok(`${fid}: inside the drawn cone: she is held and told`, Lg.inPoly(S.vis[g0.id], inPt[0], inPt[1]) && H.scene.isMoving === true && H.said.length === 1 && S.busy, H.said);
    M.tick(c, 16); H.runTimers(700);
    ok(`${fid}: ... then a battle against a demon of this zone, and that guard is gone for good (flag)`, H.battles.length === 1 && g0.gone && H.state.storyFlags[c.flagKey('gone.' + g0.id)] === true, H.battles);
    // a wall between: a point in range and angle but behind a wall is not seen
    let hidden = 0, tried = 0;
    for (const g of md.guards) for (let t = 0; t < P; t += 5) { if (g.gone) continue; const poly = Lg.visionPoly(c, md, g, t), [x0, y0, a0] = poly.eye, nr = Math.ceil(2 * md.half / (2 * Math.PI / 180));
      for (let k = 0; k <= nr; k++) { const a = a0 - md.half + 2 * md.half * k / nr, ux = Math.cos(a), uy = Math.sin(a), L = Lg.rayLen(c, x0, y0, ux, uy, md.Rpx);
        if (L > md.Rpx - 12) continue; for (let d = L + 4; d < md.Rpx; d += 4) { const x = x0 + ux * d, y = y0 + uy * d; if (solid(x, y)) continue; tried++; if (Lg.inPoly(poly, x, y)) hidden++; } } }
    ok(`${fid}: behind a wall or pillar, along the guard's line of sight, is never seen (${tried} floor points beyond the walls)`, hidden === 0, { tried, hidden }); coneHidden += tried;
  }
  ok(`all floors: the wall test met floor hidden behind walls or pillars (${coneHidden} points)`, coneHidden > 50);
};


// ---- push-ice -----------------------------------------------------------------------------------
T['push-ice'] = () => {
  const DIR = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] };
  for (const fid of U.floorsOf('frostfallCavern')) {
    const H = U.load('push-ice'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic;
    M.load(c); const S = c.state;
    const seen = [], add0 = H.scene.tweens.add; H.scene.tweens.add = cfg => { seen.push(cfg); return add0(cfg); };   // every tween the module asks for
    const addS = H.scene.add; H.scene.add = new Proxy({}, { get: (o, k) => (...a) => { const t = addS[k](...a); t.part = null; return t; } });   // a bell's painted part is set only once its PNG loads (never here)
    M.tick(c, 16);                                                       // the sprites are built on the first tick
    ok(`${fid}: every chamber modelled`, S.rooms.length === c.mechanic.rooms.length && S.rooms.length > 0);
    for (const rp of c.mechanic.rooms) {
      const R = S.rooms.find(r => r.id === rp.room);
      // the model sits on the plan's own tiles
      const blocksA = c.plan.mech.filter(a => a.kind === 'iceBlock' && a.room === R.id), crystA = c.plan.mech.filter(a => a.kind === 'stopCrystal' && a.room === R.id);
      ok(`${fid} ${R.id}: block and crystal cells land on the plan's assets`, blocksA.every(a => { const p = Lg.cellPx(R, R.start[a.id][0], R.start[a.id][1]); return p[0] === a.x * 48 && p[1] === a.y * 48; })
        && crystA.every(a => rp.crystals.some(q => { const p = Lg.cellPx(R, q[0], q[1]); return p[0] === a.x * 48 && p[1] === a.y * 48; })) && crystA.length === rp.crystals.length);
      ok(`${fid} ${R.id}: chamber floor is ice, crystals are 'o', the water cells are the plan's`, [...Array(R.gw * R.gh).keys()].every(n => { const i = n % R.gw, j = (n / R.gw) | 0, p = Lg.cellPx(R, i, j), ch = c.terrain(p[0] / 48, p[1] / 48); return R.crystal[i + ',' + j] ? ch === 'o' : ch === '~'; })
        && [...Array(R.need).keys()].every(k => { const p = Lg.cellPx(R, R.gw + k, R.row); return c.terrain(p[0] / 48, p[1] / 48) === 'w' && rp.water.some(q => q[0] === p[0] / 48 && q[1] === p[1] / 48); }));
      ok(`${fid} ${R.id}: the bell is a solid post on the door pad`, !!R.bell && c.terrain(R.bell.x, R.bell.y) === '.' && M.free(c, R.bell.x * 48 + 24, R.bell.y * 48 + 24) === false);
      const far = Lg.cellPx(R, R.gw + R.need - 1, R.row), mid = [far[0] + 48, far[1] + 48];
      ok(`${fid} ${R.id}: the water is not walkable before the bridge`, M.free(c, mid[0], mid[1]) === undefined);
      // the plan's own solution, pushed the way a player pushes: stand against the far side, hold the stick
      let good = true, n = 0;
      for (const st of rp.solution) {
        const m = /^push (\d+),(\d+) ([ESWN])$/.exec(st); if (!m) { good = false; break; }
        const k = R.blocks.findIndex(b => b && b[0] === +m[1] && b[1] === +m[2]), d = DIR[m[3]], dxw = d[0] * R.sx, dyw = d[1];
        if (k < 0) { good = false; break; }
        const r = Lg.solidRect(R, R.blocks[k]);
        const sx = dxw > 0 ? r[0] - 2 : dxw < 0 ? r[2] + 1 : (r[0] + r[2]) / 2, sy = dyw > 0 ? r[1] - 2 : dyw < 0 ? r[3] + 1 : (r[1] + r[3]) / 2;
        const ch = c.terrain(Math.floor(sx / 48), Math.floor(sy / 48));
        if (!'.~'.includes(ch) || M.free(c, sx, sy) === false) { ok(`${fid} ${R.id}: she can stand behind the block for "${st}"`, false, { ch, sx, sy }); good = false; break; }
        H.stand(c, sx, sy); const before = Lg.pack(R);
        M.input(c, { x: dxw, y: dyw, m: 1 }, H.hero.x, H.hero.y); H.wall.now += 120; M.input(c, { x: dxw, y: dyw, m: 1 }, H.hero.x, H.hero.y);
        if (Lg.pack(R) !== before) { ok(`${fid} ${R.id}: a brush against a block does not push it`, false); good = false; break; }
        H.wall.now += 200; M.input(c, { x: dxw, y: dyw, m: 1 }, H.hero.x, H.hero.y); H.flushTweens(); n++;
        if (Lg.pack(R) === before && R.fill === 0 && !S.last.moved) { ok(`${fid} ${R.id}: "${st}" moves the block`, false, S.last); good = false; break; }
        for (let i = 0; i < 100; i++) M.tick(c, 16);                     // a slide is up to 1.1 s (+ a 0.32 s fade into the water) since 2026-12-10
      }
      ok(`${fid} ${R.id}: the plan's ${rp.solution.length} pushes, done by leaning on the blocks, fill the gap`, good && R.fill === R.need && n === rp.fewestPushes, { fill: R.fill, need: R.need, n });
      ok(`${fid} ${R.id}: the bridge is walkable bank to bank and its flag is set`, M.free(c, mid[0], mid[1]) === true && H.state.storyFlags[c.flagKey('fill.' + R.id)] === R.need);
      ok(`${fid} ${R.id}: the first bridge is announced once`, H.said.filter(t => /bridge/.test(t)).length === 1, H.said);
      // blocks cannot leave the chamber: with the gap full, a block on the slipway row stops at the edge
      const spare = R.blocks.findIndex(b => b);
      if (spare >= 0) { const save = R.blocks[spare]; R.blocks[spare] = [R.gw - 1, R.row]; const r = Lg.push(R, spare, 1, 0);
        ok(`${fid} ${R.id}: with the gap full a block stops at the chamber edge`, r.moved === false && R.fill === R.need); R.blocks[spare] = save; }
      // never from the bridge
      R.blocks[0] = [R.gw - 1, R.row]; ok(`${fid} ${R.id}: a block is never pushed from the bridge side`, Lg.push(R, 0, -1, 0).moved === false);
      // the bell: every block forms again at its start, bridges stay
      H.stand(c, R.bell.x * 48 + 24 + R.sx * 44, R.bell.y * 48 + 24); const it = M.interact(c, H.hero.x, H.hero.y + 31, null);
      ok(`${fid} ${R.id}: beside the bell the pill says Ring`, !!it && it.verb === 'Ring'); it.act();
      ok(`${fid} ${R.id}: the bell forms every block again at its start; the bridge stays`, Lg.pack(R) === R.start.map(b => b.join(',')).join('|') && R.fill === R.need && M.free(c, mid[0], mid[1]) === true && /bell/.test(H.said[H.said.length - 1]));
      ok(`${fid} ${R.id}: a block is solid where it stands`, M.free(c, Lg.cellPx(R, R.start[0][0], R.start[0][1])[0] + 48, Lg.cellPx(R, R.start[0][0], R.start[0][1])[1] + 48) === false);
    }
    // Chris 2026-12-10 "too quick ... the scaling is not realistic": one fixed block size (its plinth one cell wide), no
    // tween ever scales anything, a slide is heavy (eased in AND out, about half the old speed), sinking is a fade
    const blkS = Object.values(S.spr.blk).flatMap(e => e.under ? [e, e.under] : [e]), want = [96, Math.round(96 * 108 / 112)];
    ok(`${fid}: every ice block picture is set once to one cell's size (${want.join(' x ')})`, blkS.length > 0 && blkS.every(e => Array.isArray(e.displaySize) && e.displaySize[0] === want[0] && e.displaySize[1] === want[1]), blkS.map(e => e.displaySize).slice(0, 3));
    const SCALE = ['scale', 'scaleX', 'scaleY', 'displayWidth', 'displayHeight', 'width', 'height'];
    ok(`${fid}: no tween scales, squashes or stretches anything (${seen.length} tweens)`, seen.length > 0 && seen.every(t => SCALE.every(k => !(k in t))), seen.filter(t => SCALE.some(k => k in t)).slice(0, 2));
    const slides = seen.filter(t => 'x' in t && 'y' in t);
    ok(`${fid}: every slide starts from rest and eases to a stop (Sine.easeInOut), 320-1100 ms (old: 160-520 ms, ease-out only)`, slides.length > 0 && slides.every(t => t.ease === 'Sine.easeInOut' && t.duration >= 320 && t.duration <= 1100), slides.map(t => [t.ease, t.duration]).slice(0, 4));
    ok(`${fid}: a one-cell slide takes 320 ms and a three-cell slide 600 ms (about twice the old 160 / 300 ms)`, Lg.slideMs(1) === 320 && Lg.slideMs(3) === 600);
    const fades = seen.filter(t => 'alpha' in t && !('x' in t));
    ok(`${fid}: a block that drops into the water fades out (alpha 0) as its bridge fades in (alpha 1)`, fades.some(t => t.alpha === 0) && fades.some(t => t.alpha === 1));
    H.scene.tweens.add = add0;
    // Save -> Continue mid-puzzle: push once, new visit, same blocks
    const H2 = U.load('push-ice'), d = H2.ctxFor(fid); H2.mod.load(d);
    const R2 = d.state.rooms[0], rp2 = d.mechanic.rooms[0], m2 = /^push (\d+),(\d+) ([ESWN])$/.exec(rp2.solution[0]);
    const k2 = R2.blocks.findIndex(b => b && b[0] === +m2[1] && b[1] === +m2[2]); H2.mod.logic.push(R2, k2, DIR[m2[3]][0], DIR[m2[3]][1]);
    const L = { R: R2, k: k2 }; const packed = H2.mod.logic.pack(R2);
    H2.kit.setFlag(d, 'blk.' + R2.id, packed); H2.kit.setFlag(d, 'fill.' + R2.id, R2.fill || false);
    const d2 = H2.ctxFor(fid); H2.mod.load(d2);
    ok(`${fid}: a half-solved chamber is restored from the flags`, H2.mod.logic.pack(d2.state.rooms[0]) === packed && d2.state.rooms[0].fill === R2.fill, { packed, got: H2.mod.logic.pack(d2.state.rooms[0]) });
  }
};


// ---- storm-terrace ------------------------------------------------------------------------------
// The plan's strike groups (localStorage 'qok-storm-patches' = '0', the kill switch of the 10 Dec patch storm below).
T['storm-terrace'] = () => {
  for (const fid of U.floorsOf('stormreachSpire')) {
    const H = U.load('storm-terrace'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic, P = c.mechanic.params;
    H.win.localStorage = { getItem: k => (k === 'qok-storm-patches' ? '0' : null) };
    M.load(c); const S = c.state, md = S.M;
    ok(`${fid}: the switch at '0' plays the plan's strike groups`, S.mode !== 'patch' && Lg.patchOn() === false);
    ok(`${fid}: the bundle's wind is off`, H.scene.windTowerEnabled === false);
    const zones = c.plan.zones.filter(z => z.kind === 'strikeGroup');
    ok(`${fid}: ${P.groups} groups, period ${P.periodTicks}`, md.G === P.groups && md.period === P.periodTicks && zones.length === P.groups);
    let terrace = 0, bad = 0;
    for (const z of zones) {
      const mine = new Set(md.cells[z.group].map(q => q.join(','))); terrace += mine.size;
      ok(`${fid} group ${z.group}: cells are the plan's zone, struck at tick ${z.strikeAtTick}`, mine.size === z.cells.length && z.cells.every(q => mine.has(q.join(','))) && Lg.striking(md, z.group, z.strikeAtTick) && !Lg.striking(md, z.group, z.strikeAtTick - 1));
      let st = 0, gl = 0; for (let t = 0; t < md.period; t++) { if (Lg.striking(md, z.group, t)) st++; if (Lg.glowing(md, z.group, t)) gl++;
        if (Lg.striking(md, z.group, t) !== (((t - z.group * P.ticksBetweenGroups) % md.period + md.period) % md.period < P.strikeTicks)) bad++; }
      ok(`${fid} group ${z.group}: deadly ${P.strikeTicks} ticks a period, glows the ${P.glowTicks} ticks before`, st === P.strikeTicks && gl === P.glowTicks && Lg.glowing(md, z.group, z.strikeAtTick - 1) && Lg.glowing(md, z.group, z.strikeAtTick - P.glowTicks) && !Lg.glowing(md, z.group, z.strikeAtTick - P.glowTicks - 1), { st, gl });
    }
    ok(`${fid}: the solver's danger rule, tick for tick`, bad === 0);
    let zc = 0, ledge = null; c.rawPlan.rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === 'z') { zc++; if (Lg.groupAt(md, x, y) < 0) bad++; } else { if (Lg.groupAt(md, x, y) >= 0) bad++; if (ch === '.' && !ledge) ledge = [x, y]; } }));
    ok(`${fid}: every terrace cell has a group and nothing else has (${zc} cells)`, bad === 0 && zc === terrace);
    // a ledge is never struck
    H.standCell(c, ledge[0], ledge[1]); S.grace = 0;
    for (let t = 0; t < md.period; t++) { S.clk = t * S.ms + 1; M.tick(c, 0); }
    ok(`${fid}: a roofed ledge is never struck`, H.state.hp === 100 && H.said.length === 0);
    // walk three tiles onto group-0 stone while it is safe, wait for its strike
    const z0 = zones[0], cell = z0.cells.find(q => Lg.groupAt(md, q[0] - 1, q[1]) >= 0 || c.terrain(q[0] - 1, q[1]) === '.') || z0.cells[0];
    S.clk = ((z0.strikeAtTick + P.strikeTicks + 1) % md.period) * S.ms + 1; S.grace = 0; S.trail = [];
    for (let i = 60; i >= 0; i -= 6) { H.stand(c, cell[0] * 48 + 24 - i, cell[1] * 48 + 24); M.tick(c, 0); }
    ok(`${fid}: stone that is not being struck is safe`, H.state.hp === 100);
    S.clk = ((z0.strikeAtTick - 1 + md.period) % md.period) * S.ms + 1; M.tick(c, 0);
    ok(`${fid}: glowing stone is still safe`, H.state.hp === 100 && Lg.glowing(md, 0, S.tick));
    S.clk = (z0.strikeAtTick % md.period) * S.ms + 1; M.tick(c, 0);
    const s1 = H.kit.soles(c);
    ok(`${fid}: struck -> small damage, a message, knocked back one tile along her own path`, H.state.hp === 90 && H.said.length === 1 && Math.abs(Math.hypot(s1.x - (cell[0] * 48 + 24), s1.y - (cell[1] * 48 + 24)) - 48) <= 6, { hp: H.state.hp, s1 });
    H.stand(c, cell[0] * 48 + 24, cell[1] * 48 + 24); M.tick(c, 30);
    ok(`${fid}: one strike never hits twice`, H.state.hp === 90);
    let waited = 0; while (H.state.hp === 90 && waited < md.period * S.ms * 1.5) { M.tick(c, 50); waited += 50; }
    ok(`${fid}: ... but a later strike does, as a float text`, H.state.hp === 80 && H.said.length === 1, { waited });
  }
};


// ---- storm-terrace: the patch storm (owner, 10 Dec 2026) ----------------------------------------
// "Most of the screen needs to be covered and only some small patches should be open ... The player needs to be forced to
// walk between safe patches." Every turn: the whole floor glows then is struck but for a few 1-2 cell patches chosen from
// her cell, all within the cells a child walks in the warning (her real 260 px/s at 0.85, after the tier's reaction time).
// A robot walks patch to patch as a child would (waits its reaction time, then walks at the child's pace to the patch
// nearest the stairs and stands still) on every floor at every grade tier.
const STORM_TIERS = { young: '1', mid: '3', high: '5', plan: null };
function stormRobot(H, c, opts = {}) {
  const M = H.mod, Lg = M.logic, S = c.state, P = S.P, Tm = S.Tm, plan = c.rawPlan, W = P.W, speed = opts.speed || Lg.KID_PX_S;
  const goal = plan.assets.find(a => a.kind === 'stairsNext' || a.kind === 'boss');
  const path = (a, b) => { const prev = new Map(), q = [a]; prev.set(a.join(), null);
    for (let h = 0; h < q.length; h++) { const [x, y] = q[h]; if (x === b[0] && y === b[1]) { const out = []; let k = q[h]; while (k) { out.push(k); k = prev.get(k.join()); } return out.reverse(); }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [x + dx, y + dy]; if (prev.has(n.join()) || !P.walk[n[1] * W + n[0]]) continue; prev.set(n.join(), [x, y]); q.push(n); } }
    return null; };
  let t = 0, seq = S.seq, cells = [], react = 0, arrived = false; const turns = [], bad = [];
  while (t < (opts.maxMs || 240000) && !arrived) {
    M.tick(c, 16); t += 16;
    const s = H.kit.soles(c);
    if (S.seq !== seq && S.pick) { seq = S.seq; react = Tm.react; const pk = S.pick, tg = pk.fwd[0];
      let vis = 0, str = 0; const x0 = s.x - 195, y0 = s.y - 422;                 // her phone screen (390 x 844 css px, camera zoom 1) round her
      for (let y = 0; y < P.H; y++) for (let x = 0; x < W; x++) { const px = x * 48 + 24, py = y * 48 + 24;
        if (px < x0 || px > x0 + 390 || py < y0 || py > y0 + 844 || !P.walk[y * W + x]) continue; vis++; if (Lg.struckCell(P, pk, x, y)) str++; }
      const own = Lg.struckCell(P, null, s.cx, s.cy) && !Lg.struckCell(P, pk, s.cx, s.cy);
      const far = pk.safe.filter(q => !(pk.reach[q.join()] >= 1 && pk.reach[q.join()] <= Tm.reach));
      const gd = q => P.dist[q[1] * W + q[0]], hd = gd([s.cx, s.cy]);
      turns.push({ vis, frac: vis ? str / vis : 1, n: pk.safe.length });
      if (own || far.length || !tg || !(gd(tg) < hd || hd < 0)) bad.push({ at: [s.cx, s.cy], own, far, tg, gt: tg && gd(tg), hd });
      cells = tg ? (path([s.cx, s.cy], tg) || []).slice(1) : []; }
    if (react > 0) { react -= 16; continue; }
    if (cells.length) { const [nx, ny] = cells[0], tx = nx * 48 + 24, ty = ny * 48 + 24, dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy), st = speed * 16 / 1000;
      if (d <= st) { H.stand(c, tx, ty); cells.shift(); } else H.stand(c, s.x + dx / d * st, s.y + dy / d * st); }
    const s2 = H.kit.soles(c); if (Math.abs(s2.cx - goal.x) + Math.abs(s2.cy - goal.y) <= 1) arrived = true;
  }
  return { arrived, secs: +(t / 1000).toFixed(1), turns, bad, struck: S.struck || 0 };
}
T['storm-patches'] = () => {
  for (const fid of U.floorsOf('stormreachSpire')) for (const tn in STORM_TIERS) {
    const H = U.load('storm-terrace'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic, plan = c.rawPlan, tag = `${fid} [${tn}]`;
    if (STORM_TIERS[tn]) H.state.quizDifficulty = STORM_TIERS[tn];
    H.standCell(c, plan.route[0][0], plan.route[0][1]); M.load(c); const S = c.state, P = S.P, Tm = S.Tm, W = P && P.W;
    if (!ok(`${tag}: the patch storm is the default`, S.mode === 'patch' && Lg.patchOn && Lg.patchOn() === true && Tm.tier === tn, { mode: S.mode })) continue;
    // the warning is long enough for the reach at a child's pace, from anywhere in her cell to 10 px inside the patch
    const walkMs = (Tm.reach * 48 + 10) / Lg.KID_PX_S * 1000, warnMs = Tm.glow * S.ms;
    ok(`${tag}: reach ${Tm.reach} cells fits the warning (${Math.round(warnMs)} ms = reaction ${Tm.react} + walk ${Math.round(walkMs)})`, Tm.reach >= 2 && Tm.react + walkMs <= warnMs + 1e-6 && Tm.turn === Tm.calm + Tm.glow + Tm.strike, Tm);
    if (tn === 'young') ok(`${tag}: the youngest get the longest warning`, Tm.glow * S.ms >= 1450);
    // no soft lock: from every cell she can stand on, the turn's first patch is nearer the stairs, and every patch is in reach
    let lock = [], far = 0, own = 0, sizes = 0, many = 0;
    for (let y = 0; y < P.H; y++) for (let x = 0; x < W; x++) { if (!P.walk[y * W + x] || P.dist[y * W + x] <= 1) continue;
      for (const sq of [1, 2, 3]) { const pk = Lg.choose(P, Tm, x, y, sq);
        if (!pk.fwd.length || !(P.dist[pk.fwd[0][1] * W + pk.fwd[0][0]] < P.dist[y * W + x])) lock.push([x, y]);
        if (pk.safe.some(q => !(pk.reach[q.join()] >= 1 && pk.reach[q.join()] <= Tm.reach))) far++;
        if (pk.safe.some(q => q[0] === x && q[1] === y)) own++;
        if (pk.safe.length > 8) many++;
        // patches are 1-2 cells: group the safe cells by 4-neighbour touch
        const left = new Set(pk.safe.map(q => q.join())); while (left.size) { const st = [left.values().next().value]; left.delete(st[0]); let n = 0;
          while (st.length) { const [a, b] = st.pop().split(',').map(Number); n++; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (a + dx) + ',' + (b + dy); if (left.has(k)) { left.delete(k); st.push(k); } } }
          if (n > 2) sizes++; } } }
    ok(`${tag}: from every cell, the first patch leads nearer the stairs (no soft lock)`, lock.length === 0, lock.slice(0, 6));
    ok(`${tag}: every patch is within her reach, never her own cell, a few patches of 1-2 cells`, far === 0 && own === 0 && sizes === 0 && many === 0, { far, own, sizes, many });
    // the robot: patch to patch at a child's pace, reaction first, to the stairs, no hit
    const r = stormRobot(H, c);
    const fr = r.turns.map(q => q.frac), minF = Math.min(...fr);
    ok(`${tag}: a child-paced robot walks patch to patch to the stairs without a hit (${r.secs} s, ${r.turns.length} turns)`, r.arrived && r.struck === 0 && H.state.hp === 100 && r.bad.length === 0, { arrived: r.arrived, struck: r.struck, bad: r.bad.slice(0, 3) });
    ok(`${tag}: every turn strikes at least 70% of the walkable cells on her screen (min ${Math.round(minF * 100)}%)`, r.turns.length > 3 && minF >= 0.7, fr.map(f => Math.round(f * 100)));
    // standing still on a patch through the strike: never hit (every patch of a few turns, her soles on its centre)
    const H2 = U.load('storm-terrace'), c2 = H2.ctxFor(fid); if (STORM_TIERS[tn]) H2.state.quizDifficulty = STORM_TIERS[tn];
    const mid = plan.route[Math.floor(plan.route.length / 2)]; H2.standCell(c2, mid[0], mid[1]); H2.mod.load(c2); const S2 = c2.state; S2.grace = 0;
    let stood = 0, hit = 0, struckOff = 0;
    for (let k = 0; k < 4; k++) { const sq = S2.seq; while (S2.seq === sq) H2.mod.tick(c2, 16);
      const pk = S2.pick, cell = pk.safe[k % pk.safe.length]; H2.standCell(c2, cell[0], cell[1]); const n0 = S2.struck || 0;
      while (!Lg.pphase(S2.Tm, S2.tick).strike) H2.mod.tick(c2, 16);
      while (Lg.pphase(S2.Tm, S2.tick).strike) H2.mod.tick(c2, 16);
      stood++; if ((S2.struck || 0) > n0) hit++; }
    ok(`${tag}: standing still on a safe patch through its strike is never hit (${stood} patches)`, stood === 4 && hit === 0 && H2.state.hp === 100);
    // ... and standing on any other stone is: small damage, knocked back a tile, the rule told once
    { const sq = S2.seq; while (S2.seq === sq) H2.mod.tick(c2, 16); }
    const pk = S2.pick, from = pk.from, nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(d => [from[0] + d[0], from[1] + d[1]]).find(q => Lg.struckCell(P, pk, q[0], q[1])) || from;
    S2.trail = []; for (let i = 48; i >= 0; i -= 6) { H2.stand(c2, from[0] * 48 + 24 + (nb[0] - from[0]) * (48 - i), from[1] * 48 + 24 + (nb[1] - from[1]) * (48 - i)); H2.mod.tick(c2, 1); }
    const n1 = S2.struck || 0; let guard = 0; while ((S2.struck || 0) === n1 && guard++ < 400) H2.mod.tick(c2, 16);
    const s1 = H2.kit.soles(c2);
    ok(`${tag}: stone that is not a patch is struck: a tenth of her HP, a box once, knocked back about a tile`, Lg.struckCell(P, pk, nb[0], nb[1]) && (S2.struck || 0) === n1 + 1 && H2.state.hp === 90 && H2.said.length === 1 && Math.hypot(s1.x - (nb[0] * 48 + 24), s1.y - (nb[1] * 48 + 24)) >= 30, { nb, hp: H2.state.hp, said: H2.said.length });
    // a turn already under way when she comes in (arrival, Save -> Continue) neither glows nor strikes: her first turn is a whole one
    const H3 = U.load('storm-terrace'), c3 = H3.ctxFor(fid); if (STORM_TIERS[tn]) H3.state.quizDifficulty = STORM_TIERS[tn];
    H3.state.storyFlags[c3.flagKey('clk')] = Math.round((Tm.calm + Tm.glow + 0.5) * S.ms);   // saved mid-strike
    H3.standCell(c3, mid[0], mid[1]); H3.mod.load(c3); const S3 = c3.state; S3.grace = 0; let lit = 0;
    while (Lg.pphase(S3.Tm, S3.tick).strike) { H3.mod.tick(c3, 16); if (S3.spr && S3.spr.glow && S3.spr.glow.alpha > 0) lit++; }
    ok(`${tag}: the turn under way when she comes in neither glows nor strikes`, (S3.struck || 0) === 0 && H3.state.hp === 100 && lit === 0 && S3.pick === null, { struck: S3.struck, lit });
    // coming back down from the floor above sets her down below the stairs up: that landing is safe too, and a strike's
    // knock never leaves her middle on a staircase cell (only walking INTO one fires it) (22 Dec 2026, Spire 1F)
    const up = plan.assets.find(a => a.kind === 'stairsNext');
    if (up) { const H4 = U.load('storm-terrace'), c4 = H4.ctxFor(fid); if (STORM_TIERS[tn]) H4.state.quizDifficulty = STORM_TIERS[tn];
      const way = () => { const h = c4.hero(); return [6, 9, 10, 12].includes(c4.tile(Math.floor(h.x / 48), Math.floor(h.y / 48))); };
      c4.place((up.x + 0.5) * 48, (up.y + 1.5) * 48); H4.scene.heroDir = 0; H4.mod.load(c4); const S4 = c4.state;
      for (let q = 0; S4.seq < 4 && q < 4000; q++) H4.mod.tick(c4, 16);
      ok(`${tag}: arriving from the floor above, she may stand on the landing for as long as she likes`, S4.seq >= 4 && !(S4.struck || 0) && !way(), { struck: S4.struck });
      S4.arrival = false; if (S4.P.arrivedOn) S4.P.haven[S4.P.arrivedOn[1] * S4.P.W + S4.P.arrivedOn[0]] = 0; S4.grace = 0; S4.trail = [];
      for (let q = 0; !(S4.struck || 0) && q < 4000; q++) { H4.scene.showingMessage = false; H4.mod.tick(c4, 16); }
      ok(`${tag}: a knock right under the stairs never puts her on the stairs cell`, (S4.struck || 0) > 0 && !way(), { struck: S4.struck }); }
    // the landings beside the stairs and the way in are never struck
    const hv = []; for (let i = 0; i < P.walk.length; i++) if (P.haven[i]) hv.push(i);
    ok(`${tag}: the landings by the stairs and the way in are never struck (${hv.length} cells)`, hv.length >= 2 && hv.every(i => !Lg.struckCell(P, null, i % W, Math.floor(i / W))));
  }
};


// ---- maze-hunter --------------------------------------------------------------------------------
T['maze-hunter'] = () => {
  for (const fid of U.floorsOf('sunkenTempleDungeon')) {
    const H = U.load('maze-hunter'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic, P = c.mechanic.params;
    M.load(c); const S = c.state, md = S.M, plan = c.rawPlan;
    ok(`${fid}: the bundle's own hunter is off`, H.scene.mazeHunterEnabled === false);
    const keys = Object.keys(md.adj);
    ok(`${fid}: ${P.mazeCells[0]}x${P.mazeCells[1]} halls, every doorway two-way and open floor between hall centres`, keys.length === P.mazeCells[0] * P.mazeCells[1] && keys.every(k => md.adj[k].every(q => {
      const a = k.split(',').map(Number), back = md.adj[q.join(',')].some(r => r[0] === a[0] && r[1] === a[1]); let open = true;
      const ca = Lg.centre(md, a), cb = Lg.centre(md, q); for (let i = 0; i <= 10; i++) if (c.terrain(Math.floor((ca[0] + (cb[0] - ca[0]) * i / 10) / 48), Math.floor((ca[1] + (cb[1] - ca[1]) * i / 10) / 48)) !== '.') open = false;
      return back && open && Math.abs(a[0] - q[0]) + Math.abs(a[1] - q[1]) === 1; })));
    const ha = plan.assets.find(a => a.kind === 'hunter'), hc = Lg.centre(md, md.home);
    ok(`${fid}: the hunter sleeps on the plan's hunter cell, in a dead end`, Math.floor(hc[0] / 48) === ha.x && Math.floor(hc[1] / 48) === ha.y && md.adj[md.home.join(',')].length === 1 && S.h.awake === false && S.h.x === hc[0]);
    const start = plan.assets.find(a => a.kind === 'mouth' || a.kind === 'stairsPrev'), goal = plan.assets.find(a => a.kind === 'stairsNext' || a.kind === 'boss');
    ok(`${fid}: the arrival hall, the stairs hall and the boss chamber are out of bounds for it`, md.safe['0,' + (md.H - 1)] === 1 && md.safe[Lg.cellOfTile(md, goal.x, goal.y).join(',')] === 1 && !md.safe[md.home.join(',')], md.safe);
    // the plan's straight route, walked at her own pace: no battle (the solver's battlesOnTheStraightRoute = 0)
    const walk = (pts, speed, stopAt) => { let caughtAt = null, frames = 0;
      for (let i = 0; i < pts.length && !caughtAt; i++) { const tx = pts[i][0] * 48 + 24, ty = pts[i][1] * 48 + 24;
        for (;;) { const s = H.kit.soles(c), dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy), st = speed * 16 / 1000;
          if (d <= st) { H.stand(c, tx, ty); break; } H.stand(c, s.x + dx / d * st, s.y + dy / d * st); M.tick(c, 16); frames++;
          if (H.scene.isMoving) { caughtAt = pts[i]; break; } if (stopAt && stopAt()) return { frames, caughtAt, stopped: true }; } }
      return { frames, caughtAt }; };
    H.stand(c, plan.route[0][0] * 48 + 24, plan.route[0][1] * 48 + 24); M.tick(c, 16);
    const r1 = walk(plan.route.slice(0, -1), 260);
    ok(`${fid}: walking the plan's route at her pace meets no battle (solver: ${plan.tests.solver.battlesOnTheStraightRoute})`, !r1.caughtAt && H.battles.length === 0, r1);
    ok(`${fid}: it woke after ${P.wakesAfterCellsWalked} halls, said so once, and its state is in the flags`, S.h.awake === true && S.wakes === 1 && H.said.length === 1 && /^1\|\d+,\d+\|\d+$/.test(H.state.storyFlags[c.flagKey('hunter')] || ''), [S.h.awake, H.said, H.state.storyFlags[c.flagKey('hunter')]]);
    // Save -> Continue: a new visit finds it awake in the hall it had reached
    const at = S.h.at.join(','), c2 = H.ctxFor(fid); M.load(c2);
    ok(`${fid}: Continue finds the hunter awake in the same hall`, c2.state.h.awake === true && c2.state.h.at.join(',') === at);
    // in a safe hall it never moves; standing still outside one it comes and catches her
    const last = plan.route[plan.route.length - 2]; H.stand(c, last[0] * 48 + 24, last[1] * 48 + 24);
    const safeNow = !!md.safe[Lg.cellOfPx(md, last[0] * 48 + 24, last[1] * 48 + 24).join(',')];
    const p0 = [S.h.x, S.h.y]; for (let i = 0; i < 300; i++) M.tick(c, 16);
    ok(`${fid}: while she stands in the stairs hall (or boss chamber) it does not move`, !safeNow || (S.h.x === p0[0] && S.h.y === p0[1]));
    // stand still in a hall two doors from where it is (one it can reach without crossing a stairs hall) and wait
    const dh = Lg.dists(md, S.h.at), spot = Object.keys(dh).find(k => dh[k] === 2) || Object.keys(dh).find(k => dh[k] === 1), sc = Lg.centre(md, spot.split(',').map(Number));
    H.stand(c, sc[0], sc[1]); let waited = 0;
    while (!H.scene.isMoving && waited < 120000) { M.tick(c, 16); waited += 16; }
    ok(`${fid}: standing still in the maze, it reaches her: she is held and told`, H.scene.isMoving === true && /caught/.test(H.said[H.said.length - 1]), { waited, h: S.h });
    M.tick(c, 16); H.runTimers(700);
    ok(`${fid}: ... the battle is a Temple Guard of this zone, and the hunter is home asleep again`, H.battles.length === 1 && H.battles[0].id === 'templeGuard' && S.h.awake === false && S.h.walked === 0 && S.h.x === hc[0] && S.h.y === hc[1] && H.state.storyFlags[c.flagKey('hunter')] === undefined, [H.battles, S.h]);
    // speed: never faster than its share of her pace
    H.scene.isMoving = false; S.h.awake = true; S.grace = 0; const q0 = [S.h.x, S.h.y]; let far = 0;
    for (let i = 0; i < 60; i++) { M.tick(c, 16); far = Math.max(far, Math.hypot(S.h.x - q0[0], S.h.y - q0[1])); }
    const sp = P.hunterMovesPerHeroCellMoves.split('/');
    ok(`${fid}: it walks at ${P.hunterMovesPerHeroCellMoves} of her pace`, far <= 260 * (sp[0] / sp[1]) * 0.96 + 1 && far > 0, { far, max: 260 * (sp[0] / sp[1]) * 0.96 });
    // Chris 2026-12-10 "the enemy did not seem to successfully follow the player": it hunts her along the corridors.
    // Awake in its home hall, she stands still at three spots (a hall centre 2, 3 and 4 halls away, a step to the side
    // of it): the way it still has to go (counted on the floor's tiles) only ever shrinks, it never walks past her, it
    // stays on the floor, and it reaches her within the time its path and its speed allow (and well within 20 s).
    { const spd = 260 * sp[0] / sp[1], tileOf = (x, y) => [Math.floor(x / 48), Math.floor(y / 48)], res = [];
      const walkT = (x, y) => { const t = tileOf(x, y); return '.=gtzqh'.includes(c.terrain(t[0], t[1])); };
      const dh0 = Lg.dists(md, md.home);
      for (const n of [2, 3, 4]) { const spot = Object.keys(dh0).find(k => dh0[k] === n && !md.safe[k]); if (!spot) continue;
        const ce = Lg.centre(md, spot.split(',').map(Number)), stand = [ce[0] + 30, ce[1] - 20];
        if (!walkT(...stand)) continue;
        // start: awake at home, no grace, she is already there
        const c3 = H.ctxFor(fid); M.load(c3); const S3 = c3.state; H.scene.isMoving = false; H.said.length = 0;
        H.stand(c3, stand[0], stand[1]); M.tick(c3, 16); const hm = Lg.centre(md, md.home); Object.assign(S3.h, { at: md.home.slice(), to: null, x: hm[0], y: hm[1], awake: true, walked: md.wake }); S3.grace = 0;
        const left = () => { const d = (Lg.flood || ((cc, x, y) => { const w = cc.plan.width, hh = cc.plan.height, dd = new Int32Array(w * hh).fill(-1), q = [x, y]; dd[y * w + x] = 0; for (let i = 0; i < q.length; i += 2) { const qx = q[i], qy = q[i + 1]; for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = qx + ax, ny = qy + ay; if (nx < 0 || ny < 0 || nx >= w || ny >= hh || dd[ny * w + nx] >= 0 || !".=gtzqh".includes(cc.terrain(nx, ny))) continue; dd[ny * w + nx] = dd[qy * w + qx] + 1; q.push(nx, ny); } } return dd; }))(c3, ...tileOf(stand[0], stand[1])), t = tileOf(S3.h.x, S3.h.y), v = d[t[1] * c3.plan.width + t[0]]; return v; };
        let ms = 0, worse = 0, prev = left(), minD = 1e9, back = 0, offFloor = 0; const path0 = prev;
        while (!H.scene.isMoving && ms < 20000) { M.tick(c3, 16); ms += 16; const d = Math.hypot(S3.h.x - stand[0], S3.h.y - stand[1]);
          if (!walkT(S3.h.x, S3.h.y)) offFloor++;
          if (minD < 70 && d > minD + 24) back++; minD = Math.min(minD, d);
          if (ms % 160 === 0) { const v = left(); if (v >= 0 && prev >= 0 && v > prev) worse++; if (v >= 0) prev = v; } }
        const bound = ((path0 + 2) * 48 / spd) * 1000 * 1.25 + 600;
        res.push({ n, path0, ms, bound: Math.round(bound), worse, back, offFloor, caught: H.scene.isMoving });
        H.scene.isMoving = false; }
      if (process.env.MH_DEBUG) console.log(fid, JSON.stringify(res));
      ok(`${fid}: standing still 2-4 halls away, it closes in along the corridors every time (path never longer, never past her, never off the floor) and reaches her in time (< 20 s)`,
        res.length >= 2 && res.every(r => r.caught && r.worse === 0 && r.back === 0 && r.offFloor === 0 && r.ms <= Math.min(20000, r.bound)), res); }
  }
};


// ---- matching-portals ---------------------------------------------------------------------------
T['matching-portals'] = () => {
  for (const fid of U.floorsOf('twilightDungeon')) {
    const H = U.load('matching-portals'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic, P = c.mechanic.params;
    M.load(c); const S = c.state, plan = c.rawPlan, assets = plan.assets.filter(a => a.kind === 'portal');
    ok(`${fid}: the bundle's own portals are off`, H.scene.shadowPortalEnabled === false && H.scene.portalPairs.length === 0);
    ok(`${fid}: ${P.pairs} pairs, a pad on each portal asset, on floor, each colour known and used once`, S.pads.length === 2 * P.pairs && assets.length === S.pads.length
      && S.pads.every(p => assets.some(a => a.x === p.x && a.y === p.y && a.pair === p.pair && a.colour === p.colour) && c.terrain(p.x, p.y) === '.' && Lg.COL[p.colour] !== undefined && p.twin.twin === p && p.twin.pair === p.pair)
      && new Set(S.pads.map(p => p.colour)).size === P.pairs);
    const start = plan.route[0]; H.standCell(c, start[0], start[1]); M.tick(c, 16);
    ok(`${fid}: nothing happens away from a pad`, S.hops === 0 && S.asleep === null);
    // a hop runs for HOP_MS on the module's clock (Chris 2026-12-10: smoother, slower): tick it through, watching each frame
    const through = () => { const fr = [], look = () => { const s0 = H.kit.soles(c), cam = M.camera ? M.camera(c, s0.x - 195, s0.y - 422) : null;
        fr.push({ t: S.hop ? S.hop.t : null, a: S.hop ? S.hop.alpha : 1, x: s0.x, y: s0.y, inp: M.input ? M.input(c, { x: 1, y: 0, m: 1 }) : undefined, cam, k: S.hop ? S.hop.cam : null, step: M.step(c, 0, 0, 0, 0) }); };
      for (let i = 0; i < 90 && (S.hop || !fr.length); i++) { look(); M.tick(c, 16); } look(); return fr; };   // the last frame: after the hop
    for (const pr of c.mechanic.pairs) {
      const a = S.pads.find(p => p.pair === pr.pair && p.x === pr.a[0] && p.y === pr.a[1]), b = a.twin;
      H.stand(c, a.px - 100, a.py); M.tick(c, 16);
      ok(`${fid} ${pr.colour}: near a portal its twin shines, others do not`, b.shine === true && S.pads.filter(p => p.shine).every(p => Math.hypot(p.twin.px - (a.px - 100), p.twin.py - a.py) <= 3.2 * 48 + 1));
      H.stand(c, a.px - 30, a.py); M.tick(c, 16); const n0 = S.hops;
      ok(`${fid} ${pr.colour}: beside the pad is not on it`, H.kit.soles(c).x === a.px - 30);
      H.stand(c, a.px - 8, a.py + 6); M.tick(c, 16); const fr = through(); let s = H.kit.soles(c);
      ok(`${fid} ${pr.colour}: stepping on a takes her to b`, S.hops === n0 + 1 && s.x === b.px && s.y === b.py && S.asleep === b, { s, b: [b.px, b.py] });
      { const Lm = M.logic, onA = fr.filter(q => q.x === a.px - 8), onB = fr.filter(q => q.x === b.px), last = fr[fr.length - 1], outF = fr.filter(q => q.t !== null && q.t < Lm.OUT_MS), inF = fr.filter(q => q.t !== null && q.t >= Lm.OUT_MS + Lm.PAN_MS);
        const dur = fr.filter(q => q.t !== null).length * 16, panK = fr.filter(q => q.k !== null && q.k !== undefined).map(q => q.k);
        const mono = (l, up) => l.every((q, i) => !i || (up ? q.a >= l[i - 1].a - 1e-9 : q.a <= l[i - 1].a + 1e-9));
        ok(`${fid} ${pr.colour}: the hop takes about 1 s (${dur} ms; was instant under a 0.22 s flash): she stays on a while she fades out, then lands on b`, Lm.HOP_MS >= 900 && dur >= Lm.HOP_MS - 32 && dur <= Lm.HOP_MS + 48 && onA.length * 16 >= Lm.OUT_MS - 32 && onB.length > 0 && onA.every(q => fr.indexOf(q) < fr.indexOf(onB[0])), { dur, onA: onA.length, onB: onB.length });
        ok(`${fid} ${pr.colour}: she fades out (eased), stays hidden for the short hold, fades in on b; the stick and encounter rolls wait meanwhile`, outF.length > 3 && mono(outF, false) && outF[0].a > 0.9 && inF.length > 3 && mono(inF, true) && fr.some(q => q.a === 0) && last.a === 1 && last.t === null && fr.filter(q => q.t !== null).every(q => q.inp === null && q.step === false) && last.inp === undefined, { out: outF.map(q => +q.a.toFixed(2)).slice(0, 6), in: inF.map(q => +q.a.toFixed(2)).slice(-6) });
        ok(`${fid} ${pr.colour}: the camera glides to b eased in and out (no snap)`, panK.length > 5 && panK[0] < 0.08 && panK.every((k, i) => !i || k >= panK[i - 1]) && panK[panK.length - 1] === 1 && Math.max(...panK.map((k, i) => i ? k - panK[i - 1] : 0)) < 0.12, panK.map(k => +k.toFixed(2))); }
      for (let i = 0; i < 30; i++) M.tick(c, 16); s = H.kit.soles(c);
      ok(`${fid} ${pr.colour}: the pad she arrived on sleeps while she stands on it (and no encounter roll there)`, S.hops === n0 + 1 && s.x === b.px && M.step(c, 0, 0, 0, 0) === false);
      H.stand(c, b.px + 26, b.py); M.tick(c, 16); H.stand(c, b.px, b.py); M.tick(c, 16);
      ok(`${fid} ${pr.colour}: a shuffle that stays on the pad does not re-arm it`, S.hops === n0 + 1);
      H.stand(c, b.px + 50, b.py); M.tick(c, 16); ok(`${fid} ${pr.colour}: stepping off re-arms`, S.asleep === null && M.step(c, 0, 0, 0, 0) === undefined);
      H.stand(c, b.px + 5, b.py); M.tick(c, 16); through(); s = H.kit.soles(c);
      ok(`${fid} ${pr.colour}: and on again goes back to a (two-way)`, S.hops === n0 + 2 && s.x === a.px && s.y === a.py);
      H.stand(c, a.px - 100, a.py); M.tick(c, 16);
    }
    ok(`${fid}: no message boxes, no flags, no damage`, H.said.length === 0 && Object.keys(H.state.storyFlags).length === 0 && H.state.hp === 100);
    // Continue while standing on a pad: it sleeps until she steps off
    const c2 = H.ctxFor(fid); M.load(c2); const p0 = c2.state.pads[0]; H.stand(c2, p0.px, p0.py); M.tick(c2, 16); M.tick(c2, 16);
    ok(`${fid}: loading on a pad does not throw her through it`, c2.state.hops === 0 && c2.state.asleep === p0);
  }
};


// ---- drifting-blocks ----------------------------------------------------------------------------
T['drifting-blocks'] = () => {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (const fid of U.floorsOf('voidRift')) {
    const H = U.load('drifting-blocks'), c = H.ctxFor(fid), M = H.mod, Lg = M.logic, P = c.mechanic.params;
    M.load(c); const S = c.state, plan = c.rawPlan, blocks = plan.assets.filter(a => a.kind === 'block');
    let lcm = 1, worst = 0, lanesN = 0;
    for (const g of c.mechanic.gates) for (const [j, l] of g.lanes.entries()) { lanesN++;
      const a = blocks.find(b => b.gate === g.id && b.lane === j);
      ok(`${fid} gate ${g.id} lane ${j}: block starts on the plan's cell; period ${l.periodTicks}`, a && a.x === l.x && a.y === l.yCentre - 1 + Lg.offs(l, 0) && Lg.per(l) === l.periodTicks);
      lcm = lcm * l.periodTicks / gcd(lcm, l.periodTicks);
      let okLane = true, lo = 9, hi = -9;
      for (let t = 0; t < l.periodTicks; t++) { const o = Lg.offs(l, t); lo = Math.min(lo, o); hi = Math.max(hi, o);
        if (Math.abs(o - Lg.offs(l, t + 1)) > 1) okLane = false;
        for (let f = 0; f < 1; f += 0.125) worst = Math.max(worst, Math.abs(Lg.glide(l, t + f) - o)); }
      ok(`${fid} gate ${g.id} lane ${j}: drifts ${l.amplitude} tiles either way, one tile at a time, inside its lane of 'v' cells`, okLane && lo === -l.amplitude && hi === l.amplitude
        && [-l.amplitude - 1, l.amplitude + 1].every(o => [0, 1, 2].every(k => c.terrain(l.x + k, l.yCentre + o) === 'v')));
    }
    ok(`${fid}: system period is the plan's ${P.systemPeriodTicks} ticks; the drawn block is never more than half a tile from its counted place`, lcm === P.systemPeriodTicks && S.period === lcm && worst <= 0.5 + 1e-9, { lcm, worst });
    // a patient player crosses every rift from several moments of the cycle; she can never stand where there is no ground
    const sim = (G, t0, wantIslet) => {
      const first = G.lanes[0], last = G.lanes[G.lanes.length - 1], yc = G.cy * 48 + 24;
      const allowed = (x, y) => { const f = M.free(c, x, y); if (f !== undefined) return f; return c.terrain(Math.floor(x / 48), Math.floor(y / 48)) === '.' && (x <= first.x0 - 17 || x >= last.x1 + 17 || (G.islet && (y <= first.top - 17 || y >= first.bot + 17))); };
      S.clk = t0 * S.ms; H.stand(c, first.x0 - 40, yc); M.tick(c, 0);
      let ms = 0, fell = null, rode = 0, visited = false;
      const limit = S.period * S.ms * 4;
      while (ms < limit) {
        const y0 = H.kit.soles(c).y; M.tick(c, 16); ms += 16; let s = H.kit.soles(c);
        if (s.y !== y0) rode += Math.abs(s.y - y0);
        if (!allowed(s.x, s.y)) { let fix = null;                      // the engine's unstick: nearest ground within a few px
          for (let r = 2; r <= 14 && !fix; r += 2) for (let a = 0; a < 16 && !fix; a++) { const px = s.x + Math.cos(a * Math.PI / 8) * r, py = s.y + Math.sin(a * Math.PI / 8) * r; if (allowed(px, py)) fix = [px, py]; }
          if (!fix) { fell = { at: [s.x, s.y], ms }; break; } H.stand(c, fix[0], fix[1]); s = H.kit.soles(c); }
        if (!wantIslet && s.x >= last.x1 + 17 && !Lg.blockUnder([G], s.x, s.y)) return { ok: true, ms, rode };
        // where next?
        const on = Lg.blockUnder([G], s.x, s.y), j = on ? G.lanes.indexOf(on) : (s.x < first.x0 ? -1 : G.lanes.length);
        let tgt = null;
        if (wantIslet && !on && s.x >= first.x0 && s.x < last.x1) { visited = true; }             // standing on the islet
        if (wantIslet && visited) return { ok: true, ms, rode, islet: true };
        const goIslet = wantIslet && on && j === G.islet.lane;
        const jn = G.joins.find(q => goIslet ? q.kind === 'islet' : (j === -1 ? q.kind === 'ledgeL' : (j === G.lanes.length - 1 && !wantIslet ? q.kind === 'ledgeR' : (q.kind === 'block' && q.lane === j))));
        if (jn && goIslet) tgt = [(jn.rect[0] + jn.rect[2]) / 2, G.islet.side === 'top' ? jn.rect[1] - 14 : jn.rect[3] + 14];
        else if (jn) tgt = [jn.rect[2] + 14, (jn.rect[1] + jn.rect[3]) / 2];
        else if (on) tgt = [(on.x0 + on.x1) / 2, (on.y0 + on.y1) / 2];
        if (!tgt) continue;
        const dx = tgt[0] - s.x, dy = tgt[1] - s.y, d = Math.hypot(dx, dy), st = Math.min(d, 260 * 0.016);
        if (d < 0.5) continue;
        const cand = [[s.x + dx / d * st, s.y + dy / d * st], [s.x, s.y + Math.sign(dy) * Math.min(Math.abs(dy), st)], [s.x + Math.sign(dx) * Math.min(Math.abs(dx), st), s.y]];
        for (const q of cand) if (allowed(q[0], q[1])) { H.stand(c, q[0], q[1]); break; }
      }
      return { ok: false, ms, fell, at: H.kit.soles(c) };
    };
    for (const G of S.gates) {
      const res = []; for (let t0 = 0; t0 < S.period; t0 += Math.max(1, Math.floor(S.period / 8))) res.push(sim(G, t0, false));
      ok(`${fid} gate ${G.id}: a patient player crosses from every phase tried, riding the blocks, and never falls`, res.every(r => r.ok && r.rode > 0), res.filter(r => !r.ok).slice(0, 2));
      if (G.islet) { const r = sim(G, 3, true); ok(`${fid} gate ${G.id}: the islet is reached from the block that rests against it`, r.ok && r.islet, r); }
      // no join is open in the picture with less than a tile and a half of shared edge; the void beside a block is never ground
      let thin = 1e9, thinBB = 1e9, leak = 0;
      for (let t = 0; t < S.period; t += 0.25) { S.clk = t * S.ms; M.tick(c, 0);
        for (const q of G.joins) { if (q.kind === 'block') thinBB = Math.min(thinBB, q.rect[3] - q.rect[1] + 18); else if (q.kind !== 'islet') thin = Math.min(thin, q.rect[3] - q.rect[1] + 18); }
        for (const L of G.lanes) { if (M.free(c, L.x0 + 72, L.y0 - 12) === true && !G.joins.some(q => q.kind === 'islet')) leak++; if (M.free(c, L.x0 + 72, L.y1 + 12) === true && !G.joins.some(q => q.kind === 'islet')) leak++; } }
      ok(`${fid} gate ${G.id}: an open join to a ledge always shows 1.5+ tiles of shared edge, between two blocks 1+ tile; lane void is never ground`, thin >= 72 - 1e-6 && thinBB >= 48 - 1e-6 && leak === 0, { thin, thinBB, leak });
    }
    H.standCell(c, S.gates[0].lanes[0].l.x + 1, S.gates[0].lanes[0].l.yCentre + Lg.offs(S.gates[0].lanes[0].l, 0)); S.clk = 0; M.tick(c, 0);
    ok(`${fid}: no encounter roll on a block; clock phase in the flags; nothing said, no damage`, M.step(c, 0, 0, 0, 0) === false && typeof H.state.storyFlags[c.flagKey('clk')] === 'number' && H.said.length === 0 && H.state.hp === 100);
  }
};

// ---- RUN ----
const want = process.argv.slice(2), names = want.length ? want : Object.keys(T);
for (const n of names) { const f0 = fail, p0 = pass; try { T[n](); } catch (e) { fail++; console.log(`[FAIL] ${n}: threw ${e && e.stack || e}`); }
  console.log(`${n}: ${pass - p0} pass, ${fail - f0} fail`); }
console.log(`_b-unit: ${pass} checks passed, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
module.exports = { T, ok };
