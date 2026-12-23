'use strict';
// Haunted Forest, nine rooms, played like a player: in by the south mouth, room to room through
// the gaps (the camera slides and stays inside the room she is in, the forest outside is dark),
// Save -> Continue in the Crossroads, the Phantom Stag, out by its exit; then a second visit by
// the north door (it lands her inside the north mouth and leads back out to the Ravenhollow side).
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5202/ PROBE_OUT=<dir> \
//     flock /home/user/work/e2/heavy.lock.$((RANDOM%2)) node scripts/acts/probe/mech/forest-rooms.cjs
const fs = require('fs'), path = require('path');
const { Run, L, manifest, ROOT } = require('./_a-lib.cjs');
const PLANS = process.env.D2_PLANS || '/home/user/work/plans/out';
const ID = 'hauntedForest', P = JSON.parse(fs.readFileSync(path.join(PLANS, `${ID}-f1.json`), 'utf8'));
const acts = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-hifi/manifest.json'), 'utf8'));

(async () => {
  const boss = P.assets.find(a => a.kind === 'boss'), LM2 = acts.landmarks.find(l => l.mapId === ID && l.toFloor), [rw, rh] = P.mechanic.params.roomTiles || [20, 15];
  // listed rooms (params.rooms, 10 Dec plan: rooms grow, 2-wide paths): the room a cell belongs to is the listed room
  // whose own part (out to the middle of a shared wall, to the edge on the rim) is nearest, as forest-rooms.js roomAt()
  const RM = Array.isArray(P.mechanic.params.rooms) && P.mechanic.params.rooms.length ? P.mechanic.params.rooms : null;
  const coreOf = q => { const [x0, y0, x1, y1] = q.rect; return [x0 + (x0 > 0 ? 0.5 : 0), y0 + (y0 > 0 ? 0.5 : 0), x1 + 1 - (x1 < P.width - 1 ? 0.5 : 0), y1 + 1 - (y1 < P.height - 1 ? 0.5 : 0)]; };
  const roomOf = ([cx, cy]) => { if (!RM) return [Math.floor(cx / rw), Math.floor(cy / rh)];
    const px = cx + 0.5, py = cy + 0.5; let best = null, bd = 1e9;
    for (const q of RM) { const [a, b, c, d] = coreOf(q), dd = Math.max(a - px, 0, px - c) + Math.max(b - py, 0, py - d); if (dd < bd) { bd = dd; best = q; } }
    return best.id.slice(); };
  const roomName = id => RM ? (RM.find(q => q.id.join() === id.join()) || {}).name : id.join();
  const R = new Run(ID, { bossId: boss.id, name: 'forest-rooms' });
  try {
    if (!(await R.start())) throw new Error('could not enter');
    const page = R.page;
    // where the camera looks, against the room she is in
    const view = () => R.ev(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), v = w.cameras.main.worldView, st = window.__A.mstate(), r = st.room, T = 48;
      const q = st.list ? st.list.find(q2 => q2.id[0] === r[0] && q2.id[1] === r[1]) : null;
      const X = q ? q.x0 * T : r[0] * st.rw * T, Y = q ? q.y0 * T : r[1] * st.rh * T, Wd = q ? (q.x1 - q.x0 + 1) * T : st.rw * T, Hd = q ? (q.y1 - q.y0 + 1) * T : st.rh * T;
      return { room: r, rooms: st.rooms, slide: !!st.slide, v: [Math.round(v.x), Math.round(v.y), Math.round(v.width), Math.round(v.height)], rect: [X, Y, Wd, Hd],
        inside: (v.width >= Wd || (v.x >= X - 2 && v.x + v.width <= X + Wd + 2)) && (v.height >= Hd || (v.y >= Y - 2 && v.y + v.height <= Y + Hd + 2)
          // 22 Dec 2026: past the top or bottom edge only as far as keeps her clear of the joystick and the map panel
          || (v.y + v.height > Y + Hd + 2 && Math.abs((w.hero.y - v.y) / v.height - 0.56) < 0.03) || (v.y < Y - 2 && (w.hero.y - v.y) / v.height > 0.4 && (w.hero.y - v.y) / v.height < 0.53)), zoom: w.cameras.main.zoom, floor: w.currentFloor || 1,
        legacy: { fog: !!w.fogEnabled, hunter: !!w.mazeHunterEnabled, exitY: w.forestMazeCorrectExitY }, stairs: w.mapData.reduce((n, r2) => n + r2.filter(t => t === 9 || t === 12).length, 0) }; });
    let s = await R.st(), v = await view();
    R.rec(`one floor of ${P.width}x${P.height} with the forest-rooms module; no stairs, no fog, the bundle's five-floor maze is off`, s.map === ID && s.floor === 1 && s.w === P.width && s.h === P.height && s.d2.mechanic === 'forest-rooms' && s.d2.module && v.stairs === 0 && !v.legacy.fog && !v.legacy.hunter, { s: [s.x, s.y], v });
    R.rec('she starts in the room of the south mouth and the camera is held inside it', v.room.join() === roomOf([Math.floor(s.sx / 48), Math.floor(s.sy / 48)]).join() && v.inside, v);
    // A LIVELIER FOREST (23 Dec 2026): the Stag waits ahead on her way, on plain ground, and is gone once it is beaten
    const life = () => R.ev(() => { const l = window.__A.mstate().life; return l && { at: l.at, alpha: l.stag ? +l.stag.alpha.toFixed(2) : null, mist: l.mist.length, leaves: l.leaf.length, eyes: l.eyes.length }; });
    await page.waitForTimeout(1500); const lf = await life();
    R.rec('mist, leaves and eyes are there, and the Phantom Stag stands at a turn ahead on the path', !!lf && !!lf.at && lf.alpha > 0.5 && P.rows[lf.at[1]][lf.at[0]] === '.' && lf.mist > 0 && lf.leaves > 0 && lf.eyes > 0, lf);
    await R.shot('arrive-south-room');
    // room by room to a cell of the wanted room; a screenshot in the middle of the first slide
    let shotSlide = false;
    const toRoom = async (cell, tag) => { const before = await view();
      const pr = R.go({ cell, grow: 0 });
      if (!shotSlide) { const sl = await page.waitForFunction(() => { const st = window.__A.mstate(); return st && st.slide && st.slide.t > 150; }, { timeout: 60000 }).then(() => true).catch(() => false); if (sl) { shotSlide = true; await R.shot('sliding-to-the-next-room'); } }
      const g = await pr; await page.waitForTimeout(700); const after = await view();
      R.rec(`${tag}: ${after.rooms - before.rooms} room change(s) on the way, each a slide; the camera rests inside room ${after.room}`, g.ok && after.inside && !after.slide && after.rooms > before.rooms && after.room.join() === roomOf(cell).join(), { g, after, want: roomName(roomOf(cell)) });
      await R.shot(tag.replace(/\W+/g, '-')); return g.ok; };
    const mid = (rx, ry) => { const q = RM && RM.find(q2 => q2.id[0] === rx && q2.id[1] === ry), cx = q ? (q.rect[0] + q.rect[2]) >> 1 : rx * rw + (rw >> 1), cy = q ? (q.rect[1] + q.rect[3]) >> 1 : ry * rh + (rh >> 1);
      for (let d = 0; d < 8; d++) for (const [dx, dy] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) { const c = [cx + dx, cy + dy]; if (P.rows[c[1]] && P.rows[c[1]][c[0]] === '.' && roomOf(c).join() === [rx, ry].join() && !P.assets.some(a => a.x === c[0] && a.y === c[1])) return c; } return null; };
    if (!(await toRoom(mid(1, 1), 'to the Crossroads'))) throw new Error('route');
    const before = await R.st(), rc = await R.saveContinue(), after = await R.st(), v2 = await view();
    R.rec('Save -> Continue in the Crossroads: same cell, same room lit, camera inside it', rc.ok && Math.abs(after.x - before.x) <= 1 && Math.abs(after.y - before.y) <= 1 && v2.room.join() === '1,1' && v2.inside, { at: [after.x, after.y], v2 });
    await R.shot('crossroads-resumed');
    const g = await R.go({ beside: [boss.x, boss.y], reach: 60 }); await page.waitForTimeout(700); const v3 = await view();
    R.rec('on to the Stag clearing through the gaps', g.ok && v3.room.join() === roomOf([boss.x, boss.y]).join() && v3.inside, { g, v3 });
    // one floor, two doors: after the Stag she walks on and out by the north mouth, then comes back in by it and leaves by the south one
    const m2 = P.assets.find(a => a.kind === 'mouth' && a.side === 'north'), m1 = P.assets.find(a => a.kind === 'mouth' && a.side === 'south'), land = manifest().floors[`${ID}-f1`].land.mouth2;
    if (await R.boss(boss, 1)) { await R.pilot();
      const t7 = await R.ev(([x, y]) => window.__A.tile(x, y), [boss.x, boss.y]);
      R.rec('the Stag gone, its cell is plain ground (this dungeon is left by its doors)', t7 === 0, t7);
      await R.go({ centre: [m2.x, m2.y] }, { hold: 1200 }); await page.waitForTimeout(2500); let p = await L.pos(page);
      R.rec('the north mouth leads out to the Ravenhollow side', p.map === 'overworld' && p.x === LM2.exit[0] && p.y === LM2.exit[1], p); await R.shot('exit-north');
      if (p.map === 'overworld') { await page.waitForTimeout(1500); await L.noEncounters(page); await L.walkCells(page, [[LM2.exit[0], LM2.exit[1] + 1]], { maxMs: 6000 }); await page.waitForTimeout(300);   // the engine's one-step transition cooldown: step away first
        await L.walkCells(page, [[LM2.at[0], LM2.at[1]]], { maxMs: 25000 }); await page.waitForTimeout(1200); await R.pilot(); const okS = await R.settle(); await L.noEncounters(page); const s2 = await R.st(), v4 = s2.map === ID ? await view() : null;
        R.rec('back in by the north door: she lands inside the north mouth, in its own room, not at the south door', okS && s2.map === ID && s2.floor === 1 && land && Math.abs(s2.x - land.x) <= 1 && Math.abs(s2.y - land.y) <= 2 && v4.inside && v4.room.join() === roomOf([m2.x, m2.y]).join(), { at: [s2.x, s2.y], land, v4 });
        await R.shot('north-door-arrival');
        if (s2.map === ID) { await page.waitForTimeout(1500); const l2 = await life(); R.rec('the Stag beaten: it no longer shows itself on the paths', !!l2 && !l2.at && !(l2.alpha > 0.02), l2); }
        if (s2.map === ID) { const g5 = await R.go({ centre: [m1.x, m1.y] }, { hold: 1200 }); await page.waitForTimeout(2500); p = await L.pos(page);
          R.rec('right through the forest and out by the south mouth, back at the remapped exit', p.map === 'overworld' && p.x === R.LM.exit[0] && p.y === R.LM.exit[1], { g5, p }); await R.shot('exit-south'); } } }
  } catch (e) { R.rec('probe crashed', false, String(e && e.stack || e).slice(0, 600)); await R.shot('crash').catch(() => {}); }
  process.exit((await R.finish()) ? 1 : 0);
})();
