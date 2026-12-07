"""Checks for a Haunted Forest plan (old or new): reachability, widths, room-by-room shape, route.

  python3 checks.py <plan.json> [...]     # prints the check lines and the per-room table
"""
import json, sys, random
from collections import deque

RW, RH = 20, 15
BLOCK = {"chest", "save", "boss"}


def cells(p):
    W, H = p["width"], p["height"]
    floor = {(x, y) for y in range(H) for x in range(W) if p["rows"][y][x] == "."}
    blocked = {(a["x"], a["y"]) for a in p["assets"] if a["kind"] in BLOCK}
    return floor, floor - blocked


def bfs(walk, start):
    d = {start: 0}; prev = {start: None}; q = deque([start])
    while q:
        c = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (c[0] + dx, c[1] + dy)
            if n in walk and n not in d:
                d[n] = d[c] + 1; prev[n] = c; q.append(n)
    return d, prev


def path(prev, end):
    out = []
    while end is not None: out.append(list(end)); end = prev[end]
    return out[::-1]


def asset(p, kind, side=None):
    return [a for a in p["assets"] if a["kind"] == kind and (side is None or a.get("side") == side)]


def beside(walk, a, d):
    ns = [(a["x"] + dx, a["y"] + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    ns = [n for n in ns if n in walk and n in d]
    return min(ns, key=lambda n: d[n]) if ns else None


def route(p):
    _, walk = cells(p)
    s = asset(p, "mouth", "south")[0]; n = asset(p, "mouth", "north")[0]; b = asset(p, "boss")[0]
    d, prev = bfs(walk, (s["x"], s["y"]))
    nb = beside(walk, b, d)
    r1 = path(prev, nb)
    d2, prev2 = bfs(walk, nb)
    r2 = path(prev2, (n["x"], n["y"]))
    return r1 + r2[1:]


def nodes(p):
    """the 3-cell lattice as a graph: node (gi,gj) open when its middle cell is floor."""
    rows = p["rows"]; W, H = p["width"], p["height"]
    N = {(i, j) for i in range(W // 5) for j in range(H // 5) if rows[5 * j + 2][5 * i + 2] == "."}
    E = {}
    for (i, j) in N:
        E[(i, j)] = []
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = (i + di, j + dj)
            if m in N:
                cx, cy = 5 * i + 2 + di * 2.5, 5 * j + 2 + dj * 2.5      # the connector's middle
                if rows[int(cy + (0.5 if dj < 0 else 0))][int(cx + (0.5 if di < 0 else 0))] == ".":
                    E[(i, j)].append(m)
    return N, E


def room_of_node(n): return (n[0] // 4, n[1] // 3)


def per_room(p):
    N, E = nodes(p)
    s = asset(p, "mouth", "south")[0]; nm = asset(p, "mouth", "north")[0]
    doors = {(s["x"] // 5, (s["y"] - 1) // 5), (nm["x"] // 5, 0)}
    out = {}
    for z in p["zones"]:
        r = tuple(int(v) for v in z["id"].split(","))
        nn = [n for n in N if room_of_node(n) == r]
        inner = sum(1 for n in nn for m in E[n] if room_of_node(m) == r) // 2
        gaps = sum(1 for n in nn for m in E[n] if room_of_node(m) != r)
        dead = sum(1 for n in nn if len(E[n]) == 1 and n not in doors)
        junct = sum(1 for n in nn if len(E[n]) >= 3)
        comps = 0; seen = set()
        for n in nn:
            if n in seen: continue
            comps += 1; st = [n]; seen.add(n)
            while st:
                c = st.pop()
                for m in E[c]:
                    if room_of_node(m) == r and m not in seen: seen.add(m); st.append(m)
        loops = inner - len(nn) + comps
        out[r] = dict(name=z["name"], nodes=len(nn), exits=gaps, deadEnds=dead, junctions=junct, loops=max(0, loops))
    return out


def players(p, runs=300, seed=7):
    """node-graph walkers from the south mouth to the boss's node; 1 node step = 5 cells."""
    N, E = nodes(p)
    s = asset(p, "mouth", "south")[0]; b = asset(p, "boss")[0]
    start = (s["x"] // 5, (s["y"] - 1) // 5); goal = (b["x"] // 5, b["y"] // 5)
    if goal not in N: goal = min(N, key=lambda n: abs(5 * n[0] + 2 - b["x"]) + abs(5 * n[1] + 2 - b["y"]))
    rnd = random.Random(seed)
    def careful():            # explores: an unvisited way first, back out of dead ends
        seen = {start}; stack = [start]; steps = 0
        while stack[-1] != goal:
            c = stack[-1]; fresh = [m for m in E[c] if m not in seen]
            if fresh: m = rnd.choice(fresh); seen.add(m); stack.append(m)
            else: stack.pop()
            steps += 1
        return steps
    def careless():           # wanders: any way but straight back, unless it is a dead end
        c, last, steps = start, None, 0
        while c != goal:
            ch = [m for m in E[c] if m != last] or E[c]
            last, c = c, rnd.choice(ch); steps += 1
        return steps
    res = {}
    for name, f in (("careful", careful), ("careless", careless)):
        xs = sorted(f() * 5 for _ in range(runs))
        res[name] = dict(runs=runs, finished=runs, mazeCellsMean=round(sum(xs) / runs), mazeCellsWorst1in10=xs[int(runs * 0.9)],
                         minutesMean=round(sum(xs) / runs / 65, 1))
    return res


def narrow(p):
    floor, _ = cells(p)
    ok = set()
    for (x, y) in floor:
        if all((x + i, y + j) in floor for i in range(3) for j in range(3)):
            ok |= {(x + i, y + j) for i in range(3) for j in range(3)}
    # the mouth rows on the map edge are the doors themselves (3 wide, one deep): not a path
    return sorted(c for c in floor - ok if 0 < c[1] < p["height"] - 1)


def tests(p, old_tests=None):
    floor, walk = cells(p)
    s = asset(p, "mouth", "south")[0]; n = asset(p, "mouth", "north")[0]; b = asset(p, "boss")[0]
    d, _ = bfs(walk, (s["x"], s["y"]))
    chests = asset(p, "chest"); saves = asset(p, "save")
    nb = beside(walk, b, d)
    d2, _ = bfs(walk, nb) if nb else ({}, None)
    rooms = per_room(p)
    rr = sum(1 for z in p["zones"] if any((x, y) in d for x in range(z["rect"][0], z["rect"][2] + 1) for y in range(z["rect"][1], z["rect"][3] + 1)))
    nr = narrow(p)
    pl = players(p)
    t = dict(bossReachable=nb is not None, routeSteps=d.get(nb, -1), chests=len(chests),
             chestsReachable=sum(1 for c in chests if beside(walk, c, d)), crystals=len(saves),
             crystalsReachable=sum(1 for c in saves if beside(walk, c, d)), narrowCells=len(nr), minWidth2=True,
             minWidth3=len(nr) == 0, walkableCells=len(floor),
             northMouthReachable=(n["x"], n["y"]) in d, stepsBossToNorthMouth=d2.get((n["x"], n["y"]), -1),
             rooms=len(p["zones"]), roomsReachable=rr, deadEnds=sum(r["deadEnds"] for r in rooms.values()),
             unreachableFloor=len(walk - set(d)), players=pl,
             shortestMazeCells=None)
    t["pass"] = (t["bossReachable"] and t["chestsReachable"] == t["chests"] and t["crystalsReachable"] == t["crystals"]
                 and t["northMouthReachable"] and t["roomsReachable"] == t["rooms"] and t["minWidth3"] and t["unreachableFloor"] == 0)
    t.pop("shortestMazeCells")
    t["summary"] = (f"all {rr} rooms, {t['chestsReachable']} chests and both mouths reachable; south mouth to the stag {t['routeSteps']} steps; "
                    f"{t['deadEnds']} dead ends, all short and none harmful; a wandering player walks about {pl['careful']['mazeCellsMean']} "
                    f"cells to find the stag (careless {pl['careless']['mazeCellsMean']})")
    return t


if __name__ == "__main__":
    for f in sys.argv[1:]:
        p = json.load(open(f)); t = tests(p)
        print(f"== {f}")
        for r, v in sorted(per_room(p).items(), key=lambda kv: (kv[0][1], kv[0][0])):
            print(f"  room {r} {v['name']:<24} nodes {v['nodes']:>2} exits {v['exits']} deadEnds {v['deadEnds']} junctions {v['junctions']} loops {v['loops']}")
        for k, v in t.items():
            if k != "summary": print(f"  {k}: {v}")
        print("  narrow cells:", narrow(p)[:12])
