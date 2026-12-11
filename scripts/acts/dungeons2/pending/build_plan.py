#!/usr/bin/env python3
"""Haunted Forest f1: nine rooms, each one a real maze that fills the room edge to edge, and the rooms GROW.

  python3 build_plan.py <old plan json> <new plan json out> [--seed N]   # writes the new plan, prints checks

10 Dec 2026 (owner): "The dungeon paths look way too wide. Since it is a maze, each room can be smaller but each
subsequent one needs to be larger." So:
  * paths are 2 cells wide (were 3), tree walls 1 cell inside the forest and 2 cells at the map's rim;
  * one lattice for the whole floor: node (i, j) is the 2x2 block of cells x 3i+2..3i+3, y 3j+2..3j+3, the
    walls lie on x = 3i+1 and y = 3j+1 (19 x 14 nodes on the 60 x 45 floor). A room is a rectangle of nodes;
    two rooms are parted by the same 1-cell tree wall, opened at their one gap;
  * the rooms grow along the way: South gate 2x4 nodes (7 x 13 cells + the rim: one phone screen), then
    12, 21, 28, 36, 42 and the Stag clearing 63 nodes, the largest;
  * the room graph is the one the forest always had: South gate -> Bramble bend -> East thicket -> Crossroads ->
    West thicket (side room Mossy nook) -> Crystal glade (save crystal) -> Stag clearing (the Phantom Stag on
    the way to the north mouth; side room Hollow oak). Room ids keep their names' old ids. Mouths unchanged:
    south (27,44), north (32,0).

Each room is a PERFECT maze on its nodes (a uniform spanning tree, Wilson's algorithm): every node is used
(no blank ground), no cycle (no plaza, no loose post), exactly one way between any two points of a room.
Complexity rises room by room: Wilson trees are drawn from one seeded RNG and the one closest to the room's
target is kept. Same seed, same forest.
"""
import copy, itertools, json, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import checks

args = [a for a in sys.argv[1:] if not a.startswith("--")]
OLD, OUT = args[0], args[1]
SEED = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else 7
old = json.load(open(OLD))
W, H = 60, 45
PITCH, PATH, WALL, OX, OY = 3, 2, 1, 2, 2          # node (i,j) = cells OX+3i .. +1, OY+3j .. +1
NX, NY = 19, 14
TRIES = 6000                                         # Wilson trees drawn per room

# ---- rooms: id (the old room id, kept as its name tag), name, nodes [i0, j0, i1, j1] inclusive, order on the way
ROOMS = {
    (1, 2): dict(order=1, name="South gate",    nodes=(7, 10, 8, 13)),     # 2x4 = 8
    (2, 2): dict(order=2, name="Bramble bend",  nodes=(9, 10, 11, 13)),    # 3x4 = 12
    (2, 1): dict(order=3, name="East thicket",  nodes=(12, 11, 18, 13)),   # 7x3 = 21
    (1, 1): dict(order=4, name="Crossroads",    nodes=(12, 7, 18, 10)),    # 7x4 = 28
    (0, 1): dict(order=5, name="West thicket",  nodes=(0, 7, 11, 9)),      # 12x3 = 36
    (0, 0): dict(order=6, name="Crystal glade", nodes=(0, 0, 5, 6)),       # 6x7 = 42
    (1, 0): dict(order=7, name="Stag clearing", nodes=(6, 0, 14, 6)),      # 9x7 = 63
    (0, 2): dict(order=0, name="Mossy nook",    nodes=(0, 10, 6, 13)),     # 7x4 = 28, treasure, off the West thicket
    (2, 0): dict(order=0, name="Hollow oak",    nodes=(15, 0, 18, 6)),     # 4x7 = 28, treasure, off the Stag clearing
}
LINKS = [((1, 2), (2, 2)), ((2, 2), (2, 1)), ((2, 1), (1, 1)), ((1, 1), (0, 1)), ((0, 1), (0, 0)), ((0, 0), (1, 0)),
         ((0, 1), (0, 2)), ((1, 0), (2, 0))]
SOUTH = (8, 13)                     # node under the south mouth (cells 26-27): the mouth (27,44)
NORTH = (10, 0)                     # node over the north mouth (cells 32-33): the mouth (32,0)
CHESTS = {(0, 2): 2, (2, 0): 2, (2, 2): 1, (0, 1): 1}    # per room, as before (6 in all)
SAVE_ROOM = (0, 0)
BOSS_ROOM = (1, 0)


def nodes_of(r):
    i0, j0, i1, j1 = ROOMS[r]["nodes"]
    return [(i, j) for j in range(j0, j1 + 1) for i in range(i0, i1 + 1)]


ROOM_OF = {n: r for r in ROOMS for n in nodes_of(r)}
assert len(ROOM_OF) == NX * NY and all(0 <= i < NX and 0 <= j < NY for i, j in ROOM_OF), "rooms must tile the node grid"
for r in ROOMS: ROOMS[r]["n"] = len(nodes_of(r))
order = sorted((r for r in ROOMS if ROOMS[r]["order"]), key=lambda r: ROOMS[r]["order"])
assert all(ROOMS[a]["n"] < ROOMS[b]["n"] for a, b in zip(order, order[1:])), "rooms must grow along the way"
assert ROOM_OF[SOUTH] == order[0] and ROOM_OF[NORTH] == order[-1]


def nb4(n):
    i, j = n
    return [(i + a, j + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= i + a < NX and 0 <= j + b < NY]


# ---- gaps: on each linked pair's shared wall pick the node pair that makes the way through every room long
def options(a, b):
    return [(p, q) for p in nodes_of(a) for q in nb4(p) if ROOM_OF[q] == b]


OPTS = {l: options(*l) for l in LINKS}
assert all(OPTS.values()), "linked rooms must touch"
man = lambda p, q: abs(p[0] - q[0]) + abs(p[1] - q[1])


def doors_for(choice):
    D = {r: {} for r in ROOMS}
    clash = False
    for (a, b), (p, q) in list(choice.items()) + [(("south", ROOM_OF[SOUTH]), (None, SOUTH)), (("north", ROOM_OF[NORTH]), (None, NORTH))]:
        if p is not None: clash |= p in D[a]; D[a][p] = b
        clash |= q in D[b]; D[b][q] = a
    D["clash"] = clash                                         # two doors on one node: not allowed
    return D


def gap_score(choice):
    D = doors_for(choice); s = 0
    if D["clash"]: return -1e9
    for r in ROOMS:
        ds = list(D[r])
        if ROOMS[r]["order"]:
            o = ROOMS[r]["order"]; prev = "south" if o == 1 else order[o - 2]; nxt = "north" if o == len(order) else order[o]
            inv = {v: k for k, v in D[r].items()}; a, b = inv[prev], inv[nxt]
            i0, j0, i1, j1 = ROOMS[r]["nodes"]; diam = (i1 - i0) + (j1 - j0)
            s += man(a, b) / max(1, diam)
            for k in ds:                                      # side-room doors away from the way's doors
                if k not in (a, b): s += 0.3 * min(man(k, a), man(k, b)) / max(1, diam)
        else:
            (k,) = ds; i0, j0, i1, j1 = ROOMS[r]["nodes"]
            s += 0.5 * max(man(k, c) for c in ((i0, j0), (i1, j0), (i0, j1), (i1, j1))) / max(1, (i1 - i0) + (j1 - j0))
    return s


choice = {l: OPTS[l][len(OPTS[l]) // 2] for l in LINKS}
for _ in range(6):                                             # coordinate ascent over the 8 gaps
    for l in LINKS:
        choice[l] = max(OPTS[l], key=lambda o: (gap_score({**choice, l: o}), -OPTS[l].index(o)))
DOORS = doors_for(choice); assert not DOORS.pop("clash")


def route_doors(r):
    o = ROOMS[r]["order"]; prev = "south" if o == 1 else order[o - 2]; nxt = "north" if o == len(order) else order[o]
    inv = {v: k for k, v in DOORS[r].items()}
    return inv[prev], inv[nxt]


# ---- the maze in each room
def wilson(rnd, NODES):
    S = set(NODES); ordr = NODES[:]; rnd.shuffle(ordr)
    intree = {ordr[0]}; nxt = {}
    for s in ordr[1:]:
        u = s
        while u not in intree:
            nxt[u] = rnd.choice([m for m in nb4(u) if m in S]); u = nxt[u]
        u = s
        while u not in intree:
            intree.add(u); u = nxt[u]
    return {frozenset((u, v)) for u, v in nxt.items()}


def adj(tree, NODES):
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
    NODES = nodes_of(r); A = adj(tree, NODES); doors = set(DOORS[r])
    leaves = [n for n in NODES if len(A[n]) == 1 and n not in doors]
    on = set(tpath(A, *route_doors(r))) if ROOMS[r]["order"] else {next(iter(doors))}
    def branch(n):
        k, prev = 0, None
        while n not in on and len(A[n]) <= 2 and n not in doors:
            k += 1; nx = [m for m in A[n] if m != prev]
            if not nx: break
            prev, n = n, nx[0]
        return k
    br = max((branch(n) for n in leaves), default=0)
    junc = sum(1 for n in on if len(A[n]) + (1 if n in doors else 0) >= 3) if ROOMS[r]["order"] else 0
    turns = 0
    if ROOMS[r]["order"]:
        p = tpath(A, *route_doors(r))
        for x, y, z in zip(p, p[1:], p[2:]):
            if (y[0] - x[0], y[1] - x[1]) != (z[0] - y[0], z[1] - y[1]): turns += 1
    off = len(NODES) - len(on)
    return dict(dead=len(leaves), off=off, junc=junc, cx=len(leaves) + off + junc, branch=br, turns=turns, on=on, A=A, leaves=leaves,
                path=tpath(A, *route_doors(r)) if ROOMS[r]["order"] else None)


# targets grow with the room: about a quarter of the nodes are dead ends, about half lie off the way.
# The first room is gentle (one or two short dead ends, the way plain to see).
for r, v in ROOMS.items():
    n = v["n"]
    v["dead"] = max(1, round(0.24 * n)); v["off"] = round(0.5 * n) if v["order"] else None
    v["branch"] = (1, 2) if v["order"] == 1 else (2, max(3, round(n ** 0.5) + 1))
ROOMS[order[0]].update(dead=2, off=3)


def score(r, m):
    t = ROOMS[r]; s = 10 * abs(m["dead"] - t["dead"])
    if t["off"] is not None: s += 6 * abs(m["off"] - t["off"])
    lo, hi = t["branch"]; s += 4 * max(0, lo - m["branch"], m["branch"] - hi)
    if t["order"]: s -= 0.5 * m["turns"] if t["order"] > 1 else 0
    return s


rnd = random.Random(SEED)
TREES, MET = {}, {}
for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r)):
    best = None
    for k in range(TRIES):
        tr = wilson(rnd, nodes_of(r)); m = measure(r, tr)
        if r == BOSS_ROOM and len(m["path"]) < 5: continue          # the Stag needs a few steps of the way before the mouth
        sc = score(r, m)
        if best is None or sc < best[0]: best = (sc, tr, m)
    TREES[r], MET[r] = best[1], best[2]

# ---- carve
g = [['#'] * W for _ in range(H)]
def ncells(n):
    x, y = OX + PITCH * n[0], OY + PITCH * n[1]
    return [(x + a, y + b) for a in range(PATH) for b in range(PATH)]
def link_cells(p, q):
    (a, b), (c, d) = sorted([p, q])
    if b == d: x = OX + PITCH * a + PATH; return [(x + k, OY + PITCH * b + t) for k in range(WALL) for t in range(PATH)]
    y = OY + PITCH * b + PATH; return [(OX + PITCH * a + t, y + k) for k in range(WALL) for t in range(PATH)]
def carve(cs):
    for x, y in cs: g[y][x] = '.'
for n in ROOM_OF: carve(ncells(n))
for r, tr in TREES.items():
    for e in tr: carve(link_cells(*tuple(e)))
exits = []
for (a, b) in LINKS:
    p, q = choice[(a, b)]; cs = link_cells(p, q); carve(cs)
    xs, ys = [c[0] for c in cs], [c[1] for c in cs]
    exits.append({"rooms": [list(a), list(b)], "gap": [min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1]})
sx = OX + PITCH * SOUTH[0]; nxx = OX + PITCH * NORTH[0]
carve([(sx + t, y) for t in range(PATH) for y in range(OY + PITCH * SOUTH[1] + PATH, H)])   # the south mouth, through the rim
carve([(nxx + t, y) for t in range(PATH) for y in range(0, OY)])                          # the north mouth
assert g[44][27] == '.' and g[0][32] == '.'


def rect_of(r):
    i0, j0, i1, j1 = ROOMS[r]["nodes"]
    x0, y0 = OX + PITCH * i0 - WALL, OY + PITCH * j0 - WALL
    x1, y1 = OX + PITCH * i1 + PATH, OY + PITCH * j1 + PATH          # its east / south wall
    if i0 == 0: x0 = 0
    if j0 == 0: y0 = 0
    if i1 == NX - 1: x1 = W - 1
    if j1 == NY - 1: y1 = H - 1
    return [x0, y0, x1, y1]


# ---- things: chests at the far ends of the deepest dead ends, the save crystal at a bend of the way, the Stag on the way out
def far_cells(n, frm):
    """the node's cells on its side away from `frm` (the dead end's far wall)."""
    d = (n[0] - frm[0], n[1] - frm[1]); cs = ncells(n)
    if d[0]: k = max if d[0] > 0 else min; v = k(c[0] for c in cs); return sorted(c for c in cs if c[0] == v)
    k = max if d[1] > 0 else min; v = k(c[1] for c in cs); return sorted(c for c in cs if c[1] == v)

new = copy.deepcopy(old)
keep = [a for a in new['assets'] if a['kind'] not in ('chest', 'save', 'boss')]
boss0 = next(a for a in old['assets'] if a['kind'] == 'boss')
things = []
for r, k in CHESTS.items():
    m = MET[r]; A = m["A"]
    entry = route_doors(r)[0] if ROOMS[r]["order"] else next(iter(DOORS[r]))
    depth = {n: len(tpath(A, entry, n)) for n in m["leaves"]}
    for n in sorted(m["leaves"], key=lambda n: (-depth[n], n))[:k]:
        (m_,) = A[n]; x, y = far_cells(n, m_)[0]; things.append({"kind": "chest", "x": x, "y": y})
# save crystal: a bend of the way near its middle, in the bend's outer corner (the way keeps both its cells)
p = MET[SAVE_ROOM]["path"]; bends = []
for k in range(1, len(p) - 1):
    a, b, c = p[k - 1], p[k], p[k + 1]
    if (b[0] - a[0], b[1] - a[1]) != (c[0] - b[0], c[1] - b[1]) and len(MET[SAVE_ROOM]["A"][b]) == 2 and b not in DOORS[SAVE_ROOM]: bends.append(k)
k = min(bends, key=lambda k: abs(k - len(p) / 2)); a, b, c = p[k - 1], p[k], p[k + 1]
outer = [x for x in ncells(b) if x in far_cells(b, a) and   # far from where she comes in and from where she goes out
          x in far_cells(b, c)]
sx_, sy_ = outer[0]; things.append({"kind": "save", "x": sx_, "y": sy_})
# the Stag: in the link of the way two steps before the north mouth's node (she meets it on her way out)
p = MET[BOSS_ROOM]["path"]; bl = link_cells(p[-3], p[-2])
bx, by = bl[0]; things.append({"kind": "boss", "x": bx, "y": by, "id": boss0["id"]})
new['assets'] = keep + things
new['rows'] = [''.join(r) for r in g]
for a in new['assets']:
    assert new['rows'][a['y']][a['x']] == '.', ('asset off the floor', a)

rooms_param = [{"id": list(r), "name": ROOMS[r]["name"], "nodes": list(ROOMS[r]["nodes"]), "rect": rect_of(r), "order": ROOMS[r]["order"]}
               for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r))]
new['zones'] = [{"kind": "room", "id": "%d,%d" % r, "name": ROOMS[r]["name"] + ("" if ROOMS[r]["order"] else " (treasure)"),
                 "rect": rect_of(r), "color": [255, 255, 255], "alpha": 40, "fill": False} for r in sorted(ROOMS, key=lambda r: (r[1], r[0]))]
new['mechanic'] = {"id": "forest-rooms", "params": {"rooms": rooms_param, "lattice": {"pitch": PITCH, "path": PATH, "wall": WALL, "x0": OX, "y0": OY, "nx": NX, "ny": NY},
                   "transition": "slide to the next room", "pathWidth": PATH, "treeWallThickness": WALL, "stairs": False, "lights": False},
                   "exits": exits}
new['mazeGen'] = {"algorithm": "wilson uniform spanning tree per room, best of %d draws against the room's target" % TRIES,
                  "seed": SEED, "lattice": [NX, NY], "pathWidth": PATH, "treeWallThickness": WALL, "rimThickness": 2,
                  "rooms": {",".join(map(str, r)): dict(order=ROOMS[r]["order"], name=ROOMS[r]["name"], nodes=ROOMS[r]["n"], size=[rect_of(r)[2] - rect_of(r)[0] + 1, rect_of(r)[3] - rect_of(r)[1] + 1],
                                                         deadEnds=MET[r]["dead"], offRouteNodes=MET[r]["off"], junctionsOnRoute=MET[r]["junc"], complexity=MET[r]["cx"],
                                                         longestDeadEnd=MET[r]["branch"], routeTurns=MET[r]["turns"])
                            for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r))}}
new['description'] = ("Nine rooms, each a full maze of 2-tile paths between 1-tile tree walls, edge to edge, and each room on the way "
    "is larger than the last: the South gate fits on one phone screen, then the Bramble bend, East thicket, Crossroads, "
    "West thicket (with the side path to the Mossy nook), Crystal glade (the save crystal), and the largest, the Stag clearing, "
    "with the Phantom Stag on the way to the north mouth. Two side rooms hold treasure at the ends of their dead ends: "
    "the Mossy nook (off the West thicket) and the Hollow oak (off the Stag clearing).")
new['route'] = checks.route(new)
new['tests'] = checks.tests(new, old_tests=old.get('tests'))
open(OUT, 'w').write(json.dumps(new, separators=(',', ':')))
for r in sorted(ROOMS, key=lambda r: (ROOMS[r]["order"] or 99, r)):
    v = new['mazeGen']['rooms'][",".join(map(str, r))]
    print(f"  {v['order'] or '-'} {v['name']:<14} {v['nodes']:>2} nodes {v['size'][0]}x{v['size'][1]} cells  dead ends {v['deadEnds']} (target {ROOMS[r]['dead']})"
          f"  off-route {v['offRouteNodes']} (target {ROOMS[r]['off']})  complexity {v['complexity']}  longest dead end {v['longestDeadEnd']}  turns {v['routeTurns']}")
print('gaps', {f"{a}->{b}": choice[(a, b)] for a, b in LINKS})
print('wrote', OUT, 'seed', SEED, 'tests pass' if new['tests']['pass'] else 'TESTS FAIL')
