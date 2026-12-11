'use strict';
// Crystal Cave (Act 1), crystal order (public/acts-dungeons/modules/a1-crystal-order.js), played with the
// arrow keys and the interact pill like a player:
//   floor 1, grade 1 save: the wall blocks, the plaque by the wall shows the order, the order panel
//   appears only after reading, a wrong crystal puts every crystal out (no damage), the right order opens
//   the wall, Continue after a reload keeps it open; a grade 3 save never gets the panel;
//   floors 1-5: solve and walk to the stairs (the boss on floor 5): every floor finishable;
//   kill switch qok-a1mech-crystal=0: the module is not loaded and the old colored-keys puzzle is there.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5613/ PROBE_OUT=<dir> node scripts/acts/probe/mech/a1-crystal-order.cjs
// PROBE_ONLY=switch runs just the kill-switch part; PROBE_EXPECT_OFF=1 runs everything with the switch off
// (used to show the probe fails on the old game).
const L = require('../lib.cjs');
const MAP = 'crystalCave', UP_OLD = { 1: [76, 32], 2: [49, 60], 3: [26, 25], 4: [44, 69], 5: [26, 18] };   // generated floors are frozen
// A1D2 (11 Dec): by default the acts-dungeons floors (manifest act:1; the puzzle comes from the plan); A1D2=0 = the old
// procedural floors with localStorage qok-a1d2='0'. The kill-switch part always runs on the old game (both switches off).
const OLD = process.env.A1D2 === '0', A1D2LS = OLD ? { 'qok-a1d2': '0' } : {};
const MAN = OLD ? null : JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../../../public/acts-dungeons/manifest.json'), 'utf8')).floors;
const UP = OLD ? UP_OLD : Object.fromEntries([1, 2, 3, 4, 5].map(f => { const l = MAN[`${MAP}-f${f}`].land, a = l.mouth || l.fromPrev; return [f, [a.x, a.y]]; }));
// A1D2: on a new floor she moves freely (no tile steps); walks go through the acts pilot (_a-pilot.js, planned on her mover)
const APILOT = require('fs').readFileSync(require('path').join(__dirname, '_a-pilot.js'), 'utf8');
const GOC = () => {
  const W = () => window.__PHASER_GAME__.scene.getScene('WorldMapScene'), A = window.__A, H = window.__A1MECH_HOST__, D = window.__QOK_DNG2__;
  if (D && !D.__a1c) { D.__a1c = 1; const f0 = D.free, d0 = D.footDy; D.free = (x, y) => D.ctx() ? f0(x, y) : H.free(W(), x, y); D.footDy = () => D.ctx() ? d0() : H.footDy(W()); }
  const soles = () => { const w = W(); return [Math.floor(w.hero.x / 48), Math.floor((w.hero.y + H.footDy(w)) / 48)]; };
  const goal = (t, beside) => beside ? { beside: t, reach: 12 } : { centre: t };
  window.__C.go = async (targets, { beside = false, maxSteps = 400 } = {}) => {
    const w = W(); if (w.showingMessage) await window.__C.dismiss();
    const m0 = w.currentMapId + w.currentFloor; let best = null;
    for (const t of targets) { const p = A.plan(goal(t, beside)); if (p && (!best || p.length < best.p.length)) best = { t, p }; }
    if (!best) return { ok: false, why: 'no path', at: soles() };
    if (maxSteps === 1) return { ok: true, why: 'path', at: soles() };
    let r = null;
    for (let tries = 0; tries < 4; tries++) {                    // a stuck pilot re-plans from where it stands (a lip of the mask)
      r = await A.go(goal(best.t, beside), { hold: beside ? 0 : 900, maxMs: 90000 });
      if (r.ok || r.why !== 'stuck' || w.currentMapId + w.currentFloor !== m0) break;
      const back = [[-1, 0], [1, 0], [0, -1], [0, 1]][tries]; await A.push(back[0], back[1], 250); }
    await new Promise(r2 => setTimeout(r2, 300));
    if (w.currentMapId + w.currentFloor !== m0) return { ok: true, map: w.currentMapId, floor: w.currentFloor };
    return { ok: !!r.ok, why: r.why, at: soles() };
  };
};
const results = []; let pass = 0, fail = 0;
const rec = (name, ok, info) => { results.push({ name, ok: !!ok, info }); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 400)}`); };
const OFF = process.env.PROBE_EXPECT_OFF === '1';
const HOLD = +process.env.CLIP_HOLD || 0;   // clip recording only: let the tablet popup stay up a moment before it is closed
const SHOTS = process.env.PROBE_SHOTS || L.OUT;

const PILOT = () => {
  if (window.__C) return;
  const G = () => window.__PHASER_GAME__, W = () => G().scene.getScene('WorldMapScene'), A = () => window.__QOK_A1CRYSTAL__;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const KC = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, z: 90 };
  const fire = (type, key) => { const ev = new KeyboardEvent(type, { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, bubbles: true, cancelable: true });
    try { Object.defineProperty(ev, 'keyCode', { get: () => KC[key] }); Object.defineProperty(ev, 'which', { get: () => KC[key] }); } catch (e) {} window.dispatchEvent(ev); };
  const onField = () => { const g = G(); return g.scene.isActive('WorldMapScene') && !g.scene.isPaused('WorldMapScene') && !g.scene.isActive('BattleScene'); };
  let msgs = [];
  const hook = () => { const w = W(); if (w.__cMsg) return; w.__cMsg = 1; const o = w.showMessage; w.showMessage = function (t) { msgs.push(String(t)); return o.apply(this, arguments); }; };
  const idle = async (max = 3000) => { const t0 = performance.now(); while (performance.now() - t0 < max) { const w = W(); if (!w.isMoving && !w.tweens.isTweening(w.hero)) return true; await wait(30); } return false; };
  const dismiss = async (max = 10) => { let n = 0; const w = W(); await wait(250); while (onField() && w.showingMessage && n < max) { fire('keydown', 'z'); await wait(40); fire('keyup', 'z'); await wait(300); n++; } return n; };
  const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const press = async (key) => { const w = W(), x0 = w.heroTileX, y0 = w.heroTileY, m0 = w.currentMapId + w.currentFloor; fire('keydown', key); const t0 = performance.now();
    while (performance.now() - t0 < 700 && w.heroTileX === x0 && w.heroTileY === y0 && w.currentMapId + w.currentFloor === m0) await wait(16);
    fire('keyup', key); await wait(20); await idle(); return w.heroTileX !== x0 || w.heroTileY !== y0 || w.currentMapId + w.currentFloor !== m0; };
  const pass = (x, y) => { const w = W(); const t = (w.mapData[y] || [])[x]; if (t === undefined) return false; if (t === 6 || t === 9) return false; return !!w.canMove(x, y); };
  // walk to one of the target cells (or to stand next to one with beside=true), along the engine's own canMove
  const go = async (targets, { beside = false, maxSteps = 400, into = false } = {}) => {
    const w = W(), key = (x, y) => x + ',' + y;
    for (let step = 0; step < maxSteps; step++) {
      if (w.showingMessage) await dismiss();
      const hx = w.heroTileX, hy = w.heroTileY;
      const goal = new Set(); for (const [tx, ty] of targets) { if (beside) for (const [dx, dy] of Object.values(DIRS)) goal.add(key(tx + dx, ty + dy)); else goal.add(key(tx, ty)); }
      if (goal.has(key(hx, hy))) return { ok: true, at: [hx, hy] };
      const prev = new Map([[key(hx, hy), null]]), q = [[hx, hy]]; let end = null;
      while (q.length && !end) { const [x, y] = q.shift(); for (const [k, [dx, dy]] of Object.entries(DIRS)) { const nx = x + dx, ny = y + dy, nk = key(nx, ny); if (prev.has(nk)) continue;
        const isGoal = goal.has(nk), tt = (w.mapData[ny] || [])[nx]; if (!isGoal && !pass(nx, ny)) continue; if (isGoal && !pass(nx, ny) && !into && tt !== 9 && tt !== 6) continue;
        prev.set(nk, [x, y, k]); if (isGoal) { end = nk; break; } q.push([nx, ny]); } }
      if (!end) return { ok: false, why: 'no path', at: [hx, hy] };
      let k = end, first = null; while (prev.get(k)) { const p = prev.get(k); first = p[2]; k = key(p[0], p[1]); }
      const m0 = w.currentMapId + w.currentFloor; await press(first);
      if (w.currentMapId + w.currentFloor !== m0) return { ok: true, map: w.currentMapId, floor: w.currentFloor };
    }
    return { ok: false, why: 'steps', at: [w.heroTileX, w.heroTileY] };
  };
  // stand next to (tx,ty), face it, and tap the pill
  const use = async (tx, ty) => { const w = W(); const g = await window.__C.go([[tx, ty]], { beside: true }); if (!g.ok) return { ok: false, g };
    const at = g.at || [w.heroTileX, w.heroTileY], dx = tx - at[0], dy = ty - at[1], k = Object.keys(DIRS).find(n => DIRS[n][0] === dx && DIRS[n][1] === dy);
    if (k && !window.__A) await press(k); await wait(250);
    const el = document.getElementById('a1cInteract'); if (!el || !el.classList.contains('a1c-show')) return { ok: false, why: 'no pill', at: [w.heroTileX, w.heroTileY] };
    const verb = el.textContent; el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); await wait(200);
    return { ok: true, verb }; };
  const st = () => A() && A().state();
  window.__C = { go, use, press, dismiss, idle, st, hook, msgs: () => msgs, clear: () => { msgs = []; }, pass, hp: () => window.__GAME_STATE__.player.state.hp,
    // 10 Dec: the plaque is a small floor plate; reading it opens a big tablet popup; one crystal design for every colour
    tablet: () => { const e = document.getElementById('a1cTablet'); if (!e) return null; const r = e.querySelector('.t').getBoundingClientRect();
      return { kinds: [...e.querySelectorAll('.c')].map(c => c.dataset.kind), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, text: e.__text || '',
        bases: [...e.querySelectorAll('.c img')].map(i => i.dataset.base), srcs: new Set([...e.querySelectorAll('.c img')].map(i => i.src.slice(0, 40))).size }; },
    tapTablet: async () => { const e = document.getElementById('a1cTablet'); if (!e) return false; await wait(300); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); await wait(100); return !document.getElementById('a1cTablet'); },
    looks: () => { const w = W(), L = w.children.list, keys = k => [...new Set(L.filter(o => o.texture && o.__ly === k).map(o => o.texture.key))].sort();
      const pq = L.find(o => o.texture && /^a1c_plaque_/.test(o.texture.key)), st = A().state();
      return { glass: keys('glass'), stone: keys('stone'), shine: keys('shine'), nGlass: L.filter(o => o.__ly === 'glass').length, tints: [...new Set(L.filter(o => o.__ly === 'glass').map(o => o.tintTopLeft))].length,
        oldArt: L.filter(o => o.texture && /^a1c_(dim|lit|gem)\d/.test(o.texture.key)).length,
        plaque: pq ? { w: Math.round(pq.displayWidth), h: Math.round(pq.displayHeight), x: pq.x, y: pq.y } : null, walk: st.plaque ? !!w.canMove(st.plaque[0], st.plaque[1]) : null,
        panelImgs: [...document.querySelectorAll('#a1cOrder .g img')].map(i => i.dataset.base + (/gem\d/.test(i.src) ? ':gem' : '')) }; },
    panel: () => { const e = document.getElementById('a1cOrder'); return e ? { kinds: [...e.querySelectorAll('.g')].map(g => g.dataset.kind), done: e.querySelectorAll('.g.done').length, top: e.getBoundingClientRect().top, left: e.getBoundingClientRect().left } : null; } };
  hook();
};

async function boot(page, floor, { grade = '3', ls = {}, at } = {}) {
  const s = L.save({ mapId: MAP, x: (at || UP[floor])[0], y: (at || UP[floor])[1], floor, flags: { 'boss.giantToad.defeated': true } });
  s.player.quizDifficulty = grade;
  await L.bootSave(page, s, { extra: { ...A1D2LS, ...(OFF ? { 'qok-a1mech-crystal': '0' } : {}), ...ls } });
  await page.waitForFunction(() => { const A = window.__QOK_A1CRYSTAL__; const s = A && A.state(); return s && (s.none || s.built); }, { timeout: 15000 }).catch(() => {});
  await page.evaluate(PILOT); await page.evaluate(() => window.__C.hook());
  if (!OLD) { await page.evaluate(APILOT); await page.evaluate(GOC); }
}
async function cont(page) {   // reload the page and Continue the slot's auto save (no localStorage change)
  await page.reload({ waitUntil: 'load' }); await L.toTitle(page);
  // the title's slot card, first button (the auto save: dungeon progress is auto-saved), as a player taps it
  const ok = await page.evaluate(() => window.__QOK_SAVES__.continueSlot(window.__QOK_SAVES__.activeSlot() || 1, 'auto'));
  if (!ok) throw new Error('continueSlot failed');
  await page.waitForFunction(() => { const g = window.__PHASER_GAME__, w = g.scene.getScene('WorldMapScene'); return w && g.scene.isActive('WorldMapScene') && w.hero && w.mapData; }, { timeout: 90000 });
  await page.waitForTimeout(2500); await L.noEncounters(page);
  await page.waitForFunction(() => { const A = window.__QOK_A1CRYSTAL__; const s = A && A.state(); return s && (s.none || s.built); }, { timeout: 15000 }).catch(() => {});
  await page.evaluate(PILOT); await page.evaluate(() => window.__C.hook());
  if (!OLD) { await page.evaluate(APILOT); await page.evaluate(GOC); }
}
const shot = async (page, n) => { const f = require('path').join(SHOTS, n + '.png'); await page.screenshot({ path: f }).catch(() => {}); return f; };
const ev = (page, fn, a) => page.evaluate(fn, a);

// solve a floor in order; returns the state
async function solve(page, f) {
  const st = await ev(page, () => window.__C.st());
  for (let k = 0; k < st.seq.length; k++) {
    const c = st.crystals[st.seq[k]], u = await ev(page, a => window.__C.use(a[0], a[1]), [c.x, c.y]);
    const s2 = await ev(page, () => window.__C.st());
    if (!(u.ok && u.verb === 'Touch' && (k === st.seq.length - 1 ? s2.solved : s2.n === k + 1))) { rec(`f${f}: crystal ${k + 1} of ${st.seq.length} (${st.order[k]}) lights`, false, { u, s2 }); return s2; }
    if (k === 0 && f === 1) await shot(page, 'f1-first-crystal-lit');
    if (k === st.seq.length - 1) { await page.waitForTimeout(500); await shot(page, `f${f}-wall-melting`); }
    await ev(page, () => window.__C.dismiss());
  }
  return ev(page, () => window.__C.st());
}

(async () => {
  const { browser, page, errors } = await L.launch();
  try {
    if (process.env.PROBE_ONLY !== 'switch') {
      // ---------------- floor 1, grade 1: the whole mechanic -------------------------------------------
      await boot(page, 1, { grade: '1' });
      let st = await ev(page, () => window.__C.st());
      rec('f1: the module is loaded and the floor is set up (2 crystals, a wall, a plaque)', st && st.built && st.crystals.length === 2 && st.bars.length > 0 && !!st.plaque, st);
      if (!st || !st.built) throw new Error('not set up');
      const near = st.bars.some(b => Math.max(Math.abs(b[0] - st.plaque[0]), Math.abs(b[1] - st.plaque[1])) <= 2);
      rec('f1: the plaque stands right by the crystal wall', near, { plaque: st.plaque, bars: st.bars });
      // the wall blocks: no path to the stairs, and walking into it does not move her
      const blocked = await ev(page, s => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return s.bars.every(b => !w.canMove(b[0], b[1])); }, st);
      const reach = await ev(page, s => window.__C.go([s.goal], { maxSteps: 1 }).then(r => r), st);
      const front = await ev(page, s => window.__C.go(s.bars, { beside: true }), st);
      const bar = st.bars.find(b => Math.abs(b[0] - front.at[0]) + Math.abs(b[1] - front.at[1]) === 1);
      const dir = bar ? ({ '-1,0': 'ArrowLeft', '1,0': 'ArrowRight', '0,-1': 'ArrowUp', '0,1': 'ArrowDown' })[(bar[0] - front.at[0]) + ',' + (bar[1] - front.at[1])] : null;
      let moved = dir ? await ev(page, d => window.__C.press(d), dir) : null;
      // A1D2: on a new floor she moves freely, so a press changes her (waist) cell; what counts is that her SOLES never enter the wall
      if (!OLD && moved) moved = await ev(page, s => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), H = window.__A1MECH_HOST__;
        const c = [Math.floor(w.hero.x / 48), Math.floor((w.hero.y + H.footDy(w)) / 48)]; return s.bars.some(b => b[0] === c[0] && b[1] === c[1]); }, st);
      rec('f1: the crystal wall blocks the way to the stairs', blocked && reach.why === 'no path' && front.ok && moved === false, { blocked, reach, front, moved });
      await shot(page, 'f1-wall-and-plaque');
      // crystals reachable without passing the wall
      const reachC = await ev(page, s => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), C = window.__C, key = (x, y) => x + ',' + y;
        const seen = new Set([key(w.heroTileX, w.heroTileY)]), q = [[w.heroTileX, w.heroTileY]];
        while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(x + dx, y + dy); if (seen.has(k) || !C.pass(x + dx, y + dy)) continue; seen.add(k); q.push([x + dx, y + dy]); } }
        const adj = c => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(key(c[0] + dx, c[1] + dy)));
        return { crystals: s.crystals.every(c => adj([c.x, c.y])), plaque: adj(s.plaque) }; }, st);
      rec('f1: every crystal and the plaque can be reached without passing the wall', reachC.crystals && reachC.plaque, reachC);
      // 10 Dec ("way too in the way and way too large"): a small plate flush in the floor, one cell, that blocks nothing
      const lk = await ev(page, () => window.__C.looks());
      rec('f1: the plaque is small (one cell, at most 48x48 px) and lies on its own cell', lk.plaque && lk.plaque.w <= 48 && lk.plaque.h <= 48 && Math.abs(lk.plaque.x - (st.plaque[0] * 48 + 24)) <= 4 && Math.abs(lk.plaque.y - (st.plaque[1] * 48 + 24)) <= 6, lk.plaque);
      const thru = await ev(page, s => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), C = window.__C, key = (x, y) => x + ',' + y;
        // her side, walked: the plaque cell is floor she can stand on, and with it treated as a wall nothing else becomes reachable that was not
        const fl = (skip) => { const seen = new Set([key(w.heroTileX, w.heroTileY)]), q = [[w.heroTileX, w.heroTileY]];
          while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(x + dx, y + dy); if (seen.has(k) || (skip && k === key(...s.plaque)) || !C.pass(x + dx, y + dy)) continue; seen.add(k); q.push([x + dx, y + dy]); } } return seen; };
        const a = fl(false), b = fl(true); return { onIt: a.has(key(...s.plaque)), canMove: !!w.canMove(s.plaque[0], s.plaque[1]), cells: a.size, without: b.size }; }, st);
      rec('f1: the plaque blocks no route (its cell is walkable floor)', thru.onIt && thru.canMove && thru.cells === thru.without + 1, thru);
      const one = l => l.glass.join() === 'a1c_xglass_dim,a1c_xglass_lit' && l.stone.join() === 'a1c_xstone_dim,a1c_xstone_lit' && l.shine.join() === 'a1c_xshine_dim,a1c_xshine_lit';
      rec('f1: the crystals share one design: every crystal on the floor uses the same textures (one dim, one lit; only the glass tint differs), none of the four old crystal/gem pictures',
        one(lk) && lk.nGlass === st.crystals.length * 2 && lk.tints === st.crystals.length && lk.oldArt === 0, lk);
      const p0 = await ev(page, () => window.__C.panel());
      rec('f1 grade 1: no order panel before the plaque is read', p0 === null, p0);
      // read the plaque
      await ev(page, () => window.__C.clear());
      const r = await ev(page, s => window.__C.use(s.plaque[0], s.plaque[1]), st);
      const names = { blue: 'Blue', red: 'Red', green: 'Green', gold: 'Yellow' }, want = st.order.map(o => names[o]).join(' → ');
      await page.waitForTimeout(400); await shot(page, 'f1-plaque-read');
      const tb = await ev(page, () => window.__C.tablet());
      rec(`f1: reading the plaque opens a large tablet popup with the order (${st.order.join(', ')})`, r.ok && r.verb === 'Read' && tb && tb.kinds.join() === st.order.join() && tb.text.includes(want) && tb.w >= Math.min(300, tb.vw * 0.8), { r, tb, want });
      rec('f1: the popup shows the same crystal design in each colour', tb && tb.bases.length === st.order.length && tb.bases.every(b => b === 'crystal') && tb.srcs >= 1, tb);
      const plq = await ev(page, () => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return w.children.list.filter(o => o.texture && /^a1c_plaque_/.test(o.texture.key)).map(o => o.texture.key); });
      const kidx = { blue: 0, red: 1, green: 2, gold: 3 };
      rec('f1: the plaque sprite carries the gems in that order', plq.length === 1 && plq[0] === 'a1c_plaque_' + st.order.map(o => kidx[o]).join(''), { plq });
      if (HOLD) await page.waitForTimeout(HOLD);
      const closedTap = await ev(page, () => window.__C.tapTablet());
      rec('f1: a tap closes the tablet popup', closedTap === true && (await ev(page, () => window.__C.tablet())) === null, closedTap);
      const r2 = await ev(page, s => window.__C.use(s.plaque[0], s.plaque[1]), st); const tb2 = await ev(page, () => window.__C.tablet());
      const stepK = await ev(page, () => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), C = window.__C; return ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].find(k => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k]; return C.pass(w.heroTileX + d[0], w.heroTileY + d[1]); }); });
      await page.waitForTimeout(300); const stepped = await ev(page, k => window.__C.press(k), stepK); await page.waitForTimeout(200);
      rec('f1: the popup opens again from the plaque, and one step closes it', r2.ok && r2.verb === 'Read' && !!tb2 && stepped && (await ev(page, () => window.__C.tablet())) === null, { r2, tb2: !!tb2, stepK, stepped });
      await ev(page, () => window.__C.dismiss()); await page.waitForTimeout(300);
      const p1 = await ev(page, () => window.__C.panel());
      await shot(page, 'f1-order-panel-grade1');
      rec('f1 grade 1: the order panel appears at the top left after reading, in the plaque order', p1 && p1.left < 20 && p1.top < 400 && p1.kinds.join() === st.order.join(), p1);
      const lk2 = await ev(page, () => window.__C.looks());
      rec('f1 grade 1: the panel shows the same crystal design in each colour (no gem shapes)', lk2.panelImgs.length === st.order.length && lk2.panelImgs.every(b => b === 'crystal'), lk2.panelImgs);
      // wrong order: the second crystal of the order first
      const hp0 = await ev(page, () => window.__C.hp());
      const wrongC = st.crystals[st.seq[1]];
      await ev(page, () => window.__C.clear());
      const w1 = await ev(page, c => window.__C.use(c.x, c.y), wrongC);
      const wm = (await ev(page, () => window.__C.msgs())).slice(-1)[0] || '';
      const sw = await ev(page, () => window.__C.st());
      await shot(page, 'f1-wrong-order');
      rec('f1: a wrong crystal: all go dark, a gentle message, no damage', w1.ok && sw.n === 0 && sw.lit.every(x => !x) && /dark/i.test(wm) && (await ev(page, () => window.__C.hp())) === hp0, { w1, sw, wm });
      await ev(page, () => window.__C.dismiss());
      // light the first one, then a wrong one: it resets again
      const c0 = st.crystals[st.seq[0]];
      await ev(page, c => window.__C.use(c.x, c.y), c0); const s1 = await ev(page, () => window.__C.st());
      // (floor 1 has 2 crystals: re-touching the lit one is not wrong, so the reset after a lit crystal is checked on floor 2)
      rec('f1: the first crystal of the order lights and stays lit', s1.n === 1 && s1.lit[st.seq[0]], s1);
      const pmid = await ev(page, () => window.__C.panel());
      rec('f1 grade 1: the panel ticks off the lit crystal', pmid && pmid.done === 1, pmid);
      await ev(page, () => window.__C.dismiss());
      const s2 = await solve(page, 1);
      const open = await ev(page, s => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return s.bars.every(b => w.canMove(b[0], b[1])); }, st);
      rec('f1: the right order clears the wall', s2.solved && open, { s2, open });
      await ev(page, () => window.__C.dismiss()); await page.waitForTimeout(1600);
      const pend = await ev(page, () => window.__C.panel());
      rec('f1 grade 1: the panel goes away once the wall is open', pend === null, pend);
      // persists: reload + Continue
      await cont(page);
      const sp = await ev(page, () => window.__C.st());
      const open2 = await ev(page, s => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return w.currentMapId === 'crystalCave' && w.currentFloor === 1 && s.bars.every(b => w.canMove(b[0], b[1])); }, st);
      rec('f1: the wall stays cleared after a reload (Continue)', sp && sp.solved && open2, { sp, open2 });
      await ev(page, s => window.__C.go(s.bars, { beside: true }), st); await ev(page, s => window.__C.go(s.bars), st); await page.waitForTimeout(400); await shot(page, 'f1-wall-open-after-reload');
      const g1 = await ev(page, s => window.__C.go([s.goal]), st);
      rec('f1: she walks down the stairs to B2F', g1.ok && g1.floor === 2, g1);

      // ---------------- grade 3: never the panel -------------------------------------------------------
      await boot(page, 1, { grade: '3' });
      st = await ev(page, () => window.__C.st());
      await ev(page, s => window.__C.use(s.plaque[0], s.plaque[1]), st); await ev(page, () => window.__C.dismiss()); await page.waitForTimeout(400);
      const p3 = await ev(page, () => window.__C.panel()); const rd = await ev(page, () => window.__C.st().read);
      rec('f1 grade 3: no order panel after reading', rd && p3 === null, { rd, p3 });

      // ---------------- floors 2-5: solve and finish ---------------------------------------------------
      for (const f of [2, 3, 4, 5]) {
        await boot(page, f, { grade: '2' });
        st = await ev(page, () => window.__C.st());
        const want = f <= 3 ? 3 : 4;
        if (MAN) { const me = MAN[`${MAP}-f${f}`].mechanic, KS = me.crystals.map(c => c.color);
          rec(`f${f}: the puzzle is the plan's (wall, crystals, order, plaque)`, st && JSON.stringify(st.bars) === JSON.stringify(me.gate) && JSON.stringify(st.plaque) === JSON.stringify(me.plaque)
            && st.crystals.map(c => c.x + ',' + c.y + ',' + c.kind).join() === me.crystals.map(c => c.x + ',' + c.y + ',' + c.color).join() && st.order.join() === me.order.map(i => KS[i]).join(), { st: st && { bars: st.bars, plaque: st.plaque, order: st.order }, plan: { gate: me.gate, plaque: me.plaque, order: me.order } }); }
        rec(`f${f}: ${want} crystals, a wall, a plaque by the wall`, st && st.built && st.crystals.length === want && st.bars.length && st.plaque &&
          st.bars.some(b => Math.max(Math.abs(b[0] - st.plaque[0]), Math.abs(b[1] - st.plaque[1])) <= 2), st);
        if (!st || !st.built) continue;
        const nr = await ev(page, s => window.__C.go([s.goal], { maxSteps: 1, into: true }), st);
        rec(`f${f}: the wall blocks the way to the ${f === 5 ? 'boss' : 'stairs'}`, nr.why === 'no path', nr);
        const lkf = await ev(page, () => window.__C.looks());
        rec(`f${f}: the plaque is a small walkable plate (<= 48 px) and the crystals share one design`, lkf.plaque && lkf.plaque.w <= 48 && lkf.plaque.h <= 48 && lkf.walk === true && lkf.glass.join() === 'a1c_xglass_dim,a1c_xglass_lit' && lkf.stone.length === 2 && lkf.tints === want && lkf.oldArt === 0 && lkf.nGlass === want * 2, lkf);
        await ev(page, s => window.__C.use(s.plaque[0], s.plaque[1]), st); if (HOLD && f === 4) { await page.waitForTimeout(HOLD); await shot(page, 'f4-tablet'); } await ev(page, () => window.__C.dismiss());
        if (f === 2) {   // lit, then wrong: everything resets
          const a = st.crystals[st.seq[0]], b = st.crystals[st.seq[2]];
          await ev(page, c => window.__C.use(c.x, c.y), a); await ev(page, () => window.__C.dismiss());
          await ev(page, c => window.__C.use(c.x, c.y), b); const sr = await ev(page, () => window.__C.st());
          rec('f2: one lit, then a wrong crystal: all go dark again', sr.n === 0 && sr.lit.every(x => !x), sr);
          await ev(page, () => window.__C.dismiss());
        }
        if (f === 4) await shot(page, 'f4-four-crystals-panel-grade2');
        const sf = await solve(page, f);
        rec(`f${f}: the right order (${st.order.join(', ')}) clears the wall`, sf.solved, sf);
        await ev(page, () => window.__C.dismiss());
        if (f < 5) { const g = await ev(page, s => window.__C.go([s.goal]), st); rec(`f${f}: she walks down the stairs to B${f + 1}F`, g.ok && g.floor === f + 1, g); }
        else { const g = await ev(page, s => window.__C.go([s.goal], { beside: true }), st); await shot(page, 'f5-at-the-boss'); rec('f5: she walks up to the boss', g.ok, g); }
      }
    }
    // ---------------- kill switch ----------------------------------------------------------------------
    await boot(page, 1, { ls: { 'qok-a1mech-crystal': '0', 'qok-a1d2': '0' }, at: UP_OLD[1] });
    const off = await ev(page, () => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); let n20 = 0; w.mapData.forEach(r => r.forEach(t => { if (t === 20) n20++; }));
      return { mod: !!window.__QOK_A1CRYSTAL__, pill: !!document.getElementById('a1cInteract'), n20, pillars: (w.crystalPillars || []).length, seq: (w.crystalSequenceColors || []).slice() }; });
    rec('switch off: the module is not loaded and the old colored-keys puzzle is there (tile-20 wall, old pillars)', !off.mod && !off.pill && off.n20 > 0 && off.pillars > 0, off);
  } catch (e) { rec('probe ran to the end', false, String(e && e.stack || e)); }
  const errs = errors.filter(e => !/favicon/.test(e.m));
  rec('no page errors', errs.length === 0, errs.slice(0, 5));
  await browser.close();
  console.log(`A1-CRYSTAL-ORDER ${pass}/${pass + fail}`);
  require('fs').writeFileSync(require('path').join(L.OUT, 'a1-crystal-order.json'), JSON.stringify(results, null, 1));
  process.exit(fail ? 1 : 0);
})();
