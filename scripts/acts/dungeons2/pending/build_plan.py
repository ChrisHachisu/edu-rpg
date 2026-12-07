#!/usr/bin/env python3
"""Haunted Forest f1: nine rooms, each one a real maze that fills the room edge to edge.

  python3 build_plan.py <old plan json> <new plan json out> [--seed N]   # writes the new plan, prints checks

Lattice (what forest-rooms and the old plans already use): a room is 20 x 15 cells = 4 x 3 NODES.
Node (gi, gj) is the 3x3 block of cells x 5gi+1..5gi+3, y 5gj+1..5gj+3; between two neighbouring
nodes lies a 2-cell tree wall, opened into a 3-wide corridor when the two nodes are linked. So the
corridor is always 3 cells and the wall always 2 cells, everywhere.

Each room is a PERFECT maze on its 12 nodes (a uniform spanning tree, Wilson's algorithm): every
node is used, so there is no blank or unused ground and no open plaza (there is no cycle, so no
2x2 corner post ever stands alone and no 4x4 patch of ground opens), every wall joins the room's
edge, and there is exactly one way between any two points of a room. The rooms are joined by the
same room graph as before (a tree: no room loop), through gaps on the shared room edge.

Complexity rises room by room along the main route: each room has a target (dead ends, nodes off
the main route, the longest dead-end branch); Wilson trees are drawn from one seeded RNG and the
first tree that best meets the room's target is kept. Same seed, same forest.
"""
import copy, json, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import checks

args = [a for a in sys.argv[1:] if not a.startswith("--")]
OLD, OUT = args[0], args[1]
SEED = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else 7
old = json.load(open(OLD))
W, H, RW, RH = 60, 45, 20, 15
NX, NY = 4, 3                       # nodes per room
TRIES = 20000                       # Wilson trees drawn per room

# ---- room graph: (room a, local node) <-> (room b, local node). The order matters to the unit test
# (forest-rooms.unit.cjs walks each gap a->b then b->a, teleporting between tests; a teleport into
# a room next to the one she was in counts as a walk-through), so each test starts in the room the
# last one ended in, or in a room not next to it. Same pairs and gap cells as the 7 Dec plan.
GAPS = [
    (((1, 2), (3, 1)), ((2, 2), (0, 1))),   # South gate -> Bramble bend    [39,36]
    (((2, 1), (2, 2)), ((2, 2), (2, 0))),   # East thicket / Bramble bend   [51,29]
    (((2, 1), (0, 1)), ((1, 1), (3, 1))),   # East thicket -> Crossroads    [39,21]
    (((1, 0), (3, 0)), ((2, 0), (0, 0))),   # Stag clearing -> Hollow oak   [39,1]
    (((1, 0), (0, 2)), ((0, 0), (3, 2))),   # Stag clearing / Crystal glade [19,11]
    (((0, 1), (1, 0)), ((0, 0), (1, 2))),   # West thicket -> Crystal glade [6,14]
    (((0, 1), (3, 1)), ((1, 1), (0, 1))),   # West thicket / Crossroads     [19,21]
    (((0, 1), (0, 2)), ((0, 2), (0, 0))),   # West thicket -> Mossy nook    [1,29]
]
SOUTH = ((1, 2), (1, 2))            # the south mouth (27,44) sits under node (5,8)
NORTH = ((1, 0), (2, 0))            # the north mouth (32,0) sits over node (6,0)
BOSS_LINK = ((1, 0), (1, 1), (2, 1))  # the Stag stands at (30,7), in the link (5,1)-(6,1): it is kept open

# ---- per room: the order she meets it on the main route (0 = side room) and its target.
#   dead  = dead ends (leaf nodes that hold no door)
#   off   = nodes off the main route (wrong ways to wander into)
#   cx    = complexity = dead + off + junctions on her way (places she must choose)
#   branch= the longest dead-end branch, in nodes (min, max)
# The 4x3 node grid is two-coloured, so a room's route length has a fixed parity and `off` can only
# move in steps of two in most rooms (and is at most 7 in the Stag room, whose route must pass the
# Stag): `cx` is the measure that rises EVERY room; dead and off never fall and end higher.
ROOMS = {
    (1, 2): dict(order=1, name="South gate",    dead=1, off=2, cx=4,  branch=(1, 2)),
    (2, 2): dict(order=2, name="Bramble bend",  dead=2, off=2, cx=6,  branch=(1, 1)),
    (2, 1): dict(order=3, name="East thicket",  dead=2, off=4, cx=8,  branch=(1, 3)),
    (1, 1): dict(order=4, name="Crossroads",    dead=3, off=4, cx=10, branch=(1, 2)),
    (0, 1): dict(order=5, name="West thicket",  dead=3, off=6, cx=12, branch=(2, 3)),
    (0, 0): dict(order=6, name="Crystal glade", dead=4, off=7, cx=14, branch=(2, 4)),
    (1, 0): dict(order=7, name="Stag clearing", dead=4, off=7, cx=16, branch=(2, 5)),
    (0, 2): dict(order=0, name="Mossy nook",    dead=3, off=None, cx=None, branch=(2, 5)),
    (2, 0): dict(order=0, name="Hollow oak",    dead=3, off=None, cx=None, branch=(2, 5)),
}
CHESTS = {(0, 2): 2, (2, 0): 2, (2, 2): 1, (0, 1): 1}    # per room, as in the 7 Dec plan (6 in all)
SAVE_ROOM = (0, 0)

# doors of each room: local node -> what it leads to
DOORS = {r: {} for r in ROOMS}
for (ra, na), (rb, nb) in GAPS:
    DOORS[ra][na] = rb; DOORS[rb][nb] = ra
DOORS[SOUTH[0]][SOUTH[1]] = "south"; DOORS[NORTH[0]][NORTH[1]] = "north"
ORDER = {v["order"]: r for r, v in ROOMS.items() if v["order"]}


def route_doors(r):
    """(entry node, exit node) of the main route in room r (the Stag room ends at the north mouth)."""
    o = ROOMS[r]["order"]
    prev = "south" if o == 1 else ORDER[o - 1]
    nxt = "north" if o == len(ORDER) else ORDER[o + 1]
    d = {v: k for k, v in DOORS[r].items()}
    return d[prev], d[nxt]


NODES = [(i, j) for j in range(NY) for i in range(NX)]


def nbrs(n):
    i, j = n
    return [(i + di, j + dj) for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= i + di < NX and 0 <= j + dj < NY]


def wilson(rnd):
    """A uniform spanning tree of the 4x3 node grid: loop-erased random walks (Wilson 1996)."""
    order = NODES[:]; rnd.shuffle(order)
    intree = {order[0]}; nxt = {}
    for s in order[1:]:
        u = s
        while u not in intree:
            nxt[u] = rnd.choice(nbrs(u)); u = nxt[u]
        u = s
        while u not in intree:
            intree.add(u); u = nxt[u]
    return {frozenset((u, v)) for u, v in nxt.items()}


def adj(tree):
    A = {n: [] for n in NODES}
    for e in tree:
        u, v = tuple(e); A[u].append(v); A[v].append(u)
    return A


def tpath(A, a, b):
    prev = {a: None}; st = [a]
    while st:
        c = st.pop()
        for m in A[c]:
            if m not in prev: prev[m] = c; st.append(m)
    out = [b]
    while out[-1] != a: out.append(prev[out[-1]])
    return out[::-1]


def measure(r, tree):
    A = adj(tree); doors = set(DOORS[r])
    leaves = [n for n in NODES if len(A[n]) == 1 and n not in doors]
    if ROOMS[r]["order"]:
        a, b = route_doors(r)
        on = set(tpath(A, a, b))
    else:
        on = {next(iter(doors))}
    # dead-end branch length: from each leaf back to the first node with another way on
    def branch(n):
        k, prev = 0, None
        while n not in on and len(A[n]) <= 2 and n not in doors:
            k += 1; nx = [m for m in A[n] if m != prev]
            if not nx: break
            prev, n = n, nx[0]
        return k
    br = max((branch(n) for n in leaves), default=0)
    turns = 0
    junc = sum(1 for n in on if len(A[n]) + (1 if n in doors else 0) >= 3) if ROOMS[r]["order"] else 0
    if ROOMS[r]["order"]:
        p = tpath(A, *route_doors(r))
        for x, y, z in zip(p, p[1:], p[2:]):
            if (y[0] - x[0], y[1] - x[1]) != (z[0] - y[0], z[1] - y[1]): turns += 1
    off = len(NODES) - len(on)
    return dict(dead=len(leaves), off=off, junc=junc, cx=len(leaves) + off + junc, branch=br, turns=turns, on=on, A=A, leaves=leaves)


def score(r, m):
    t = ROOMS[r]; s = 0
    s += 10 * abs(m["dead"] - t["dead"])
    if t["off"] is not None: s += 10 * abs(m["off"] - t["off"]) + 8 * abs(m["cx"] - t["cx"])
    lo, hi = t["branch"]; s += 4 * max(0, lo - m["branch"], m["branch"] - hi)
    s += 0.5 * (m["turns"] if t["order"] and t["order"] <= 2 else -m["turns"]) if t["order"] else 0
    return s


rnd = random.Random(SEED)
TREES, MET = {}, {}
for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r)):
    best = None
    for k in range(TRIES):
        tr = wilson(rnd)
        if r == BOSS_LINK[0] and frozenset(BOSS_LINK[1:]) not in tr: continue
        m = measure(r, tr)
        if r == BOSS_LINK[0] and not {BOSS_LINK[1], BOSS_LINK[2]} <= m["on"]: continue   # the Stag stands on the way out
        sc = score(r, m)
        if best is None or sc < best[0]: best = (sc, tr, m)
    TREES[r], MET[r] = best[1], best[2]

# ---- carve
g = [['#'] * W for _ in range(H)]
def gnode(r, n): return (NX * r[0] + n[0], NY * r[1] + n[1])
def opennode(gi, gj):
    for y in range(5 * gj + 1, 5 * gj + 4):
        for x in range(5 * gi + 1, 5 * gi + 4): g[y][x] = '.'
def openlink(p, q):
    (a, b), (c, d) = sorted([p, q])
    opennode(a, b); opennode(c, d)
    if b == d:
        for y in range(5 * b + 1, 5 * b + 4):
            for x in range(5 * a + 4, 5 * c + 1): g[y][x] = '.'
    else:
        for y in range(5 * b + 4, 5 * d + 1):
            for x in range(5 * a + 1, 5 * a + 4): g[y][x] = '.'
for r, tr in TREES.items():
    for e in tr:
        u, v = tuple(e); openlink(gnode(r, u), gnode(r, v))
exits = []
for (ra, na), (rb, nb) in GAPS:
    p, q = gnode(ra, na), gnode(rb, nb); openlink(p, q)
    (a, b), (c, d) = sorted([p, q])
    gap = [5 * a + 4, 5 * b + 1, 2, 3] if b == d else [5 * a + 1, 5 * b + 4, 3, 2]
    exits.append({"rooms": [list(ra), list(rb)], "gap": gap})
for (x, y) in [(26, 44), (27, 44), (28, 44), (31, 0), (32, 0), (33, 0)]: g[y][x] = '.'

# ---- things: chests at the far end of the deepest dead ends, the save crystal by the route, the Stag as before
def wall_side(r, n, first=None):
    """the middle cell of one of node n's sides that has trees beyond it (out of the way)."""
    gi, gj = gnode(r, n); cx, cy = 5 * gi + 2, 5 * gj + 2
    for di, dj in ([first] if first else []) + [(0, -1), (-1, 0), (1, 0), (0, 1)]:
        if g[cy + 2 * dj][cx + 2 * di] == '#': return cx + di, cy + dj
    return cx, cy

new = copy.deepcopy(old)
new['rows'] = [''.join(r) for r in g]
keep = [a for a in new['assets'] if a['kind'] not in ('chest', 'save')]
things = []
for r, k in CHESTS.items():
    m = MET[r]; A = m["A"]; doors = set(DOORS[r])
    entry = route_doors(r)[0] if ROOMS[r]["order"] else next(iter(doors))
    depth = {n: len(tpath(A, entry, n)) for n in m["leaves"]}
    for n in sorted(m["leaves"], key=lambda n: (-depth[n], n))[:k]:
        (m_,) = A[n]                                       # the far end of the dead end, away from its opening
        x, y = wall_side(r, n, (n[0] - m_[0], n[1] - m_[1])); things.append({"kind": "chest", "x": x, "y": y})
m = MET[SAVE_ROOM]; A = m["A"]; p = tpath(A, *route_doors(SAVE_ROOM)); n = p[len(p) // 2]
x, y = wall_side(SAVE_ROOM, n); things.append({"kind": "save", "x": x, "y": y})   # on the way, against the trees
new['assets'] = keep + things
for a in new['assets']:
    assert new['rows'][a['y']][a['x']] == '.', ('asset off the floor', a)

new['mechanic']['exits'] = exits
new['mazeGen'] = {"algorithm": "wilson uniform spanning tree per room, best of %d draws against the room's target" % TRIES,
                  "seed": SEED, "nodesPerRoom": [NX, NY], "pathWidth": 3, "treeWallThickness": 2,
                  "rooms": {",".join(map(str, r)): dict(order=ROOMS[r]["order"], name=ROOMS[r]["name"], deadEnds=MET[r]["dead"],
                                                         offRouteNodes=MET[r]["off"], junctionsOnRoute=MET[r]["junc"], complexity=MET[r]["cx"], longestDeadEnd=MET[r]["branch"], routeTurns=MET[r]["turns"])
                            for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r))}}
new['description'] = ("Nine rooms, each a full maze of 3-tile paths between 2-tile tree walls, edge to edge. The way is seven rooms "
    "and each is a little harder than the last: South gate (one short dead end), Bramble bend, East thicket, Crossroads, "
    "West thicket (with the side path to the Mossy nook), Crystal glade (the save crystal), then the Stag clearing with "
    "the Phantom Stag on the way to the north mouth. Two side rooms hold treasure at the ends of their dead ends: "
    "the Mossy nook (off the West thicket) and the Hollow oak (off the Stag clearing).")
new['route'] = checks.route(new)
new['tests'] = checks.tests(new, old_tests=old.get('tests'))
open(OUT, 'w').write(json.dumps(new, separators=(',', ':')))
for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r)):
    v = new['mazeGen']['rooms'][",".join(map(str, r))]
    print(f"  {v['order'] or '-'} {v['name']:<14} dead ends {v['deadEnds']} (target {ROOMS[r]['dead']})  off-route nodes {v['offRouteNodes']}"
          f" (target {ROOMS[r]['off']})  complexity {v['complexity']} (target {ROOMS[r]['cx']})  longest dead end {v['longestDeadEnd']}  turns on the way {v['routeTurns']}")
print('wrote', OUT, 'seed', SEED, 'tests pass' if new['tests']['pass'] else 'TESTS FAIL')
