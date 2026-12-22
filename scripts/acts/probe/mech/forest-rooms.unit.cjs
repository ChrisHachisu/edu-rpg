'use strict';
// Rules of the nine forest rooms against the Haunted Forest plan (no browser).
//   node scripts/acts/probe/mech/forest-rooms.unit.cjs
// Any plan: the grid of params.roomTiles rooms, or (10 Dec) params.rooms, rooms of their own sizes; the pending
// plan is checked with D2_PLANS pointing at a folder that holds it.
const F = require('./_fake.cjs');
const w = F.world('hauntedForest', 1, 'forest-rooms'), P = w.plan, M = P.mechanic, st = () => w.ctx.state, cam = w.scene.cameras.main;
const LIST = Array.isArray(M.params.rooms) ? M.params.rooms : null;
const C = (c) => [(c[0] + .5) * 48, (c[1] + .5) * 48], [rw, rh] = M.params.roomTiles || [0, 0];
// a room's cells [x0, y0, x1, y1] from the plan (not from the module)
const cellsOf = (id) => LIST ? LIST.find(r => r.id.join() === id.join()).rect : [id[0] * rw, id[1] * rh, id[0] * rw + rw - 1, id[1] * rh + rh - 1];
const roomOfCell = (x, y) => LIST ? LIST.filter(r => x > r.rect[0] && x < r.rect[2] && y > r.rect[1] && y < r.rect[3]).map(r => r.id)[0] : [Math.floor(x / rw), Math.floor(y / rh)];
const mouth = P.assets.find(a => a.kind === 'mouth' && a.side === 'south');
w.setSoles(...C([mouth.x, mouth.y - 2])); w.idle(100);
F.check('she arrives in the room of the south mouth; nothing else is lit', st().room.join() === roomOfCell(mouth.x, mouth.y - 2).join(), st().room);
let ok = true; const log = [];
for (const ex of M.exits) { const [a, b] = ex.rooms, [gx, gy, gw, gh] = ex.gap, horiz = gw < gh;   // a gap in an upright wall is crossed sideways
  for (const [from, to] of [[a, b], [b, a]]) {
    const T = cellsOf(to), d = horiz ? [(T[0] + T[2]) / 2 > gx ? 1 : -1, 0] : [0, (T[1] + T[3]) / 2 > gy ? 1 : -1];   // towards the middle of `to`
    // start two cells before the gap on the `from` side, in the middle of the path
    const mid = horiz ? [d[0] > 0 ? gx - 2 : gx + gw + 1, gy + 1] : [gx + 1, d[1] > 0 ? gy - 2 : gy + gh + 1];
    w.setSoles(...C(mid)); w.idle(700);
    const r0 = st().room.join(); let frames = 0, slid = false, forced = 0, camOk = true;
    while (frames < 400) { const before = w.soles(); w.frame(st().slide ? null : { x: d[0], y: d[1], m: 1 }, 16); frames++;
      if (st().slide) { slid = true; const after = w.soles(); if (Math.hypot(after[0] - before[0], after[1] - before[1]) > 1) forced++; }
      else if (slid) break; }
    const [sx, sy] = w.soles(), R = w.mod._debug.rect(st(), st().room), c = w.mod.camera(w.ctx, 0, 0, cam, 16);
    const inside = sx > R.x + 20 && sx < R.x + R.w - 20 && sy > R.y + 20 && sy < R.y + R.h - 20;
    // the view never leaves the room: scroll within the room's rectangle (or centred when the room is smaller)
    const vw = cam.width, vh = cam.height; camOk = (R.w <= vw || (c.x >= R.x - 1 && c.x + vw <= R.x + R.w + 1)) && (R.h <= vh || (c.y >= R.y - 1 && c.y + vh <= R.y + R.h + 1)
      // 22 Dec 2026: past the top or bottom edge only while that keeps her clear of the map panel and the joystick
      || (c.y < R.y && w.ctx.hero().y - c.y < vh * 0.51) || (c.y + vh > R.y + R.h && Math.abs((w.ctx.hero().y - c.y) / vh - 0.56) < 0.02));
    const good = r0 === from.join() && st().room.join() === to.join() && slid && inside && camOk && forced > 5;
    log.push([from.join(), '>', to.join(), good ? 'ok' : JSON.stringify({ r0, room: st().room, slid, inside, camOk, forced })]); if (!good) ok = false; } }
F.check(`all ${M.exits.length} gaps, both ways: the room changes once she is through, the camera slides, she is carried past the trees, the view ends inside the new room`, ok, log.filter(l => l[3] !== 'ok'));
if (LIST) {   // rooms of their own sizes: the room changes hands at the middle of the shared wall, not before
  const a = LIST[0], b = LIST[1], ex = M.exits.find(e => e.rooms.some(r => r.join() === a.id.join()) && e.rooms.some(r => r.join() === b.id.join()));
  const [gx, gy, gw, gh] = ex.gap, horiz = gw < gh, T = b.rect, d = horiz ? [(T[0] + T[2]) / 2 > gx ? 1 : -1, 0] : [0, (T[1] + T[3]) / 2 > gy ? 1 : -1];
  w.setSoles(...C(horiz ? [gx - d[0] * 2, gy + 1] : [gx + 1, gy - d[1] * 2])); w.idle(700);
  const wall = horiz ? (gx + .5) * 48 : (gy + .5) * 48, at = (v) => horiz ? w.soles()[0] : w.soles()[1];
  const seen = []; for (let k = 0; k < 120 && st().room.join() === a.id.join(); k++) { w.frame({ x: d[0], y: d[1], m: 1 }, 16); seen.push(Math.round(at())); }
  const past = (at() - wall) * (horiz ? d[0] : d[1]);
  F.check('rooms of their own sizes: she changes room just past the middle of the shared wall (a few px), not before', st().room.join() === b.id.join() && past >= 0 && past < 24, { past, room: st().room });
  // a room smaller than the view is shown whole and centred
  const small = LIST.filter(r => (r.rect[2] - r.rect[0] + 1) * 48 <= cam.width && (r.rect[3] - r.rect[1] + 1) * 48 <= cam.height);
  let cen = true; for (const r of small) { const c0 = [(r.rect[0] + r.rect[2] + 1) / 2, (r.rect[1] + r.rect[3] + 1) / 2]; w.setSoles(...C([Math.round(c0[0]), Math.round(c0[1])])); w.idle(800);
    w.setSoles(...C([Math.round(c0[0]), Math.round(c0[1])])); w.idle(300);      // (a slide in carries her on: put her back once it is over)
    const c = w.mod.camera(w.ctx, 0, 0, cam, 16), mid = [c.x + cam.width / 2, c.y + cam.height / 2];
    if (st().room.join() !== r.id.join() || Math.abs(mid[0] - c0[0] * 48) > 2 || Math.abs(mid[1] - c0[1] * 48) > 2) cen = false; }
  F.check(`a room smaller than the phone's view is centred, whole (${small.map(r => r.name).join(', ') || 'none'})`, small.length > 0 && cen, small.map(r => r.name));
}
F.check('no flags are written (the room is where she stands)', Object.keys(w.flags).length === 0);
F.done('forest-rooms.unit');
