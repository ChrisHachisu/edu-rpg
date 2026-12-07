#!/usr/bin/env python3
"""Haunted Forest f1: a simpler nine-room maze that gets a little harder room by room.

  python3 build_plan.py <old plan json> <new plan json out>    # writes the new plan, prints checks

The floor is the same 3-cell-path lattice as before: node (gi, gj) is the 3x3 block of cells
x 5gi+1..5gi+3, y 5gj+1..5gj+3; a link between two neighbouring nodes opens the 2-cell tree wall
between them. A room is 4 x 3 nodes. Room-to-room gaps are links across a room edge.
"""
import json, sys, copy

OLD, OUT = sys.argv[1], sys.argv[2]
old = json.load(open(OLD))
W, H, RW, RH = 60, 45, 20, 15

# ---- the design: per room (rx, ry), local node links (a,b)-(a,b); 'clear' = merged open area
ROOMS = {
    # 1 South gate: in at the south mouth, straight up, one turn east.
    (1, 2): dict(order=1, links=[((1, 2), (1, 1)), ((1, 1), (2, 1)), ((2, 1), (3, 1))]),
    # 2 Bramble bend: a winding path and ONE short dead end (the chest).
    (2, 2): dict(order=2, links=[((0, 1), (1, 1)), ((1, 1), (1, 0)), ((1, 0), (2, 0)),
                                 ((1, 1), (2, 1))]),                      # dead end: chest (52,37)
    # 3 East thicket: TWO short dead ends.
    (2, 1): dict(order=3, links=[((2, 2), (2, 1)), ((2, 1), (1, 1)), ((1, 1), (0, 1)),
                                 ((2, 1), (3, 1)), ((3, 1), (3, 0)),      # dead end 1 (chest)
                                 ((1, 1), (1, 2))]),                      # dead end 2
    # 4 Crossroads: a LOOP round the middle (both ways reach the west gap) and one dead end.
    (1, 1): dict(order=4, links=[((3, 1), (2, 1)),
                                 ((2, 1), (2, 0)), ((2, 0), (1, 0)), ((1, 0), (0, 0)), ((0, 0), (0, 1)),
                                 ((2, 1), (2, 2)), ((2, 2), (1, 2)), ((1, 2), (0, 2)), ((0, 2), (0, 1)),
                                 ((2, 0), (3, 0))]),                      # dead end
    # 5 West thicket: a loop, a dead end with a chest, and the side path down to the Mossy nook.
    (0, 1): dict(order=5, links=[((3, 1), (2, 1)),
                                 ((2, 1), (2, 0)), ((2, 0), (1, 0)),
                                 ((2, 1), (2, 2)), ((2, 2), (1, 2)), ((1, 2), (1, 1)), ((1, 1), (1, 0)),
                                 ((1, 0), (0, 0)),                        # dead end: chest (2,17)
                                 ((1, 2), (0, 2))]),                      # side way to the Mossy nook
    # 6 Crystal glade: a loop up to the save crystal, two dead ends, then east to the Stag.
    (0, 0): dict(order=6, links=[((1, 2), (1, 1)), ((1, 1), (1, 0)), ((1, 0), (2, 0)),
                                 ((1, 2), (2, 2)), ((2, 2), (2, 1)), ((2, 1), (2, 0)),
                                 ((2, 0), (3, 0)), ((3, 0), (3, 1)), ((3, 1), (3, 2)),
                                 ((1, 1), (0, 1)), ((0, 1), (0, 0)), ((0, 1), (0, 2))]),  # two dead ends
    # 7 Stag clearing: a short approach with a dead end, then the open clearing (Stag, north mouth).
    (1, 0): dict(order=7, clear=[(1, 0), (2, 0), (3, 0), (1, 1), (2, 1), (3, 1)],
                 links=[((0, 2), (1, 2)), ((1, 2), (2, 2)), ((2, 2), (3, 2)), ((3, 2), (3, 1)),
                        ((1, 2), (1, 1)),
                        ((0, 2), (0, 1)), ((0, 1), (0, 0))]),             # dead end up the west side
    # side rooms (treasure), one way in each
    (0, 2): dict(order=0, links=[((0, 0), (0, 1)), ((0, 1), (1, 1)), ((0, 1), (0, 2))]),
    (2, 0): dict(order=0, links=[((0, 0), (1, 0)), ((0, 0), (0, 1)), ((0, 1), (0, 2)),
                                 ((0, 2), (1, 2)), ((1, 2), (2, 2))]),
}
# room-to-room gaps: (room a, local node), (room b, local node)
# room-to-room gaps: (room a, local node), (room b, local node). The module does not read this list;
# the unit test walks each gap a->b then b->a and teleports her between tests, and a teleport into a
# room next to the one she was in counts as a walk-through (the module carries her on for a moment).
# So the list is ordered so that each test starts in the room the last one ended in, or in a room
# that is not next to it.
GAPS = [
    (((1, 2), (3, 1)), ((2, 2), (0, 1))),   # South gate -> Bramble bend   [39,36] same as before
    (((2, 1), (2, 2)), ((2, 2), (2, 0))),   # East thicket / Bramble bend  [51,29] (was x41)
    (((2, 1), (0, 1)), ((1, 1), (3, 1))),   # East thicket -> Crossroads   [39,21] same
    (((1, 0), (3, 0)), ((2, 0), (0, 0))),   # Stag clearing -> Hollow oak  [39,1] (was East thicket [41,14])
    (((1, 0), (0, 2)), ((0, 0), (3, 2))),   # Stag clearing / Crystal glade [19,11] same
    (((0, 1), (1, 0)), ((0, 0), (1, 2))),   # West thicket -> Crystal glade [6,14] (was x16)
    (((0, 1), (3, 1)), ((1, 1), (0, 1))),   # West thicket / Crossroads    [19,21] same
    (((0, 1), (0, 2)), ((0, 2), (0, 0))),   # West thicket -> Mossy nook   [1,29] (was South gate [19,31])
]


g = [['#'] * W for _ in range(H)]
def gnode(r, n): return (4 * r[0] + n[0], 3 * r[1] + n[1])
def opennode(gi, gj):
    for y in range(5 * gj + 1, 5 * gj + 4):
        for x in range(5 * gi + 1, 5 * gi + 4): g[y][x] = '.'
def openlink(p, q):
    (a, b), (c, d) = sorted([p, q])
    opennode(a, b); opennode(c, d)
    if b == d:   # horizontal
        for y in range(5 * b + 1, 5 * b + 4):
            for x in range(5 * a + 4, 5 * c + 1): g[y][x] = '.'
    else:
        for y in range(5 * b + 4, 5 * d + 1):
            for x in range(5 * a + 1, 5 * a + 4): g[y][x] = '.'
for r, R in ROOMS.items():
    for p, q in R['links']: openlink(gnode(r, p), gnode(r, q))
    if R.get('clear'):
        cs = [gnode(r, n) for n in R['clear']]
        x0 = min(5 * c[0] + 1 for c in cs); x1 = max(5 * c[0] + 3 for c in cs)
        y0 = min(5 * c[1] + 1 for c in cs); y1 = max(5 * c[1] + 3 for c in cs)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1): g[y][x] = '.'
exits = []
for (ra, na), (rb, nb) in GAPS:
    p, q = gnode(ra, na), gnode(rb, nb); openlink(p, q)
    (a, b), (c, d) = sorted([p, q])
    gap = [5 * a + 4, 5 * b + 1, 2, 3] if b == d else [5 * a + 1, 5 * b + 4, 3, 2]
    exits.append({"rooms": [list(ra), list(rb)], "gap": gap})
# the mouths: south (27,44) under node (5,8); north (32,0) over node (6,0)
for (x, y) in [(26, 44), (27, 44), (28, 44), (31, 0), (32, 0), (33, 0)]: g[y][x] = '.'

new = copy.deepcopy(old)
new['rows'] = [''.join(r) for r in g]
A = {a['kind'] + str(i): a for i, a in enumerate(new['assets'])}
moved = []
def chest_to(oldxy, newxy):
    for a in new['assets']:
        if a['kind'] == 'chest' and (a['x'], a['y']) == oldxy:
            a['x'], a['y'] = newxy; moved.append(f'chest {oldxy}->{newxy}')
# every asset must stand on floor; report any that does not
for a in new['assets']:
    assert new['rows'][a['y']][a['x']] == '.', ('asset off the floor', a)
new['mechanic']['exits'] = exits
new['description'] = ("Nine rooms of 3-tile paths that get a little harder one room at a time. The way is seven rooms: "
    "South gate (one turn), Bramble bend (one dead end), East thicket (two dead ends), Crossroads (a loop), "
    "West thicket (a loop, a chest, and the side path to the Mossy nook), Crystal glade (the save crystal), "
    "then the Stag clearing with the Phantom Stag and the north mouth. Two side rooms hold treasure: "
    "the Mossy nook (off the West thicket) and the Hollow oak (off the Stag clearing).")
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import checks
new['route'] = checks.route(new)
new['tests'] = checks.tests(new, old_tests=old.get('tests'))
assert new['tests']['pass'], new['tests']
open(OUT, 'w').write(json.dumps(new, separators=(',', ':')))
print('wrote', OUT, 'moved:', moved or 'none')
