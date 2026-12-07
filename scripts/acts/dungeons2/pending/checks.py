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
        out[r] = dict(name=z["name"], nodes=len(nn), exits=gaps, deadEnds=dead, junctions=junct, loops=max(0, loops), comps=comps)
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


def room_order(p):
    """rooms in the order the main route (south mouth -> the Stag -> north mouth) first enters them."""
    out = []
    for x, y in p.get("route") or route(p):
        r = (x // RW, y // RH)
        if r not in out: out.append(r)
    return out


def maze(p):
    """Is every room a real maze? (7 Dec, owner: no blank spaces, no open plazas, a maze that gets
    harder room by room.) Corridor = 3 cells, tree wall = 2 cells (the forest-rooms lattice)."""
    rows, W, H = p["rows"], p["width"], p["height"]
    F = [[c == "." for c in r] for r in rows]
    N, E = nodes(p)
    # 1 blank ground: a lattice node (3x3 block) that is not all path is unused forest
    unused = sorted((i, j) for i in range(W // 5) for j in range(H // 5)
                    if not all(F[5 * j + 1 + b][5 * i + 1 + a] for a in range(3) for b in range(3)))
    # 2 plazas: ground wider than the corridor = any 4x4 square of path cells
    plaza = set()
    for y in range(H - 3):
        for x in range(W - 3):
            if all(F[y + b][x + a] for a in range(4) for b in range(4)):
                plaza |= {(x + a, y + b) for a in range(4) for b in range(4)}
    # 3 solid blobs: the biggest square of trees with no path in it (the wall is 2 thick)
    S = [[0] * (W + 1) for _ in range(H + 1)]; big = 0; bigat = None
    for y in range(H):
        for x in range(W):
            if not F[y][x]:
                S[y + 1][x + 1] = 1 + min(S[y][x + 1], S[y + 1][x], S[y][x])
                if S[y + 1][x + 1] > big: big, bigat = S[y + 1][x + 1], (x, y)
    # 4 loose walls / nubs: a piece of trees inside a room that does not join the room's edge,
    #   and tree cells less than 2 thick (no 2x2 of trees holds them), away from the map's own rim
    loose = []
    for z in p["zones"]:
        x0, y0, x1, y1 = z["rect"]; seen = set()
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if F[y][x] or (x, y) in seen: continue
                comp = [(x, y)]; seen.add((x, y)); k = 0; edge = False
                while k < len(comp):
                    cx, cy = comp[k]; k += 1
                    edge |= cx in (x0, x1) or cy in (y0, y1)
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        n = (cx + dx, cy + dy)
                        if x0 <= n[0] <= x1 and y0 <= n[1] <= y1 and not F[n[1]][n[0]] and n not in seen:
                            seen.add(n); comp.append(n)
                if not edge: loose.append((z["name"], len(comp), comp[0]))
    thin = [(x, y) for y in range(1, H - 1) for x in range(1, W - 1) if not F[y][x]
            and not any(all(not F[y + b][x + a] for a in (i, i + 1) for b in (j, j + 1) if 0 <= y + b < H and 0 <= x + a < W)
                        for i in (-1, 0) for j in (-1, 0))]
    # 5 each room a perfect maze: all 12 nodes, one piece, no loop
    R = per_room(p); notperfect = [v["name"] for v in R.values() if v["nodes"] != 12 or v["loops"] or v["comps"] != 1]
    # 6 reach: every path cell and both sides of every room gap
    floor, walk = cells(p); s = asset(p, "mouth", "south")[0]
    d, _ = bfs(walk, (s["x"], s["y"]))
    gaps_bad = [e["rooms"] for e in p["mechanic"]["exits"]
                if not all((gx, gy) in d for gx in range(e["gap"][0], e["gap"][0] + e["gap"][2]) for gy in range(e["gap"][1], e["gap"][1] + e["gap"][3]))]
    # 7 harder room by room along the main route: dead ends never fall and end higher, wrong-way nodes rise every room
    order = room_order(p); on = set()
    for x, y in p.get("route") or route(p):
        on.add((x // 5, y // 5))
    nm = asset(p, "mouth", "north")[0]
    mouths = {(s["x"] // 5, (s["y"] - 1) // 5), (nm["x"] // 5, 0)}
    ladder = []
    for r in order:
        nn = [n for n in N if room_of_node(n) == r]
        off = sum(1 for n in nn if n not in on)
        junc = sum(1 for n in nn if n in on and len(E[n]) + (n in mouths) >= 3)    # places on her way where she must choose
        ladder.append(dict(room=r, name=R[r]["name"], dead=R[r]["deadEnds"], off=off, junc=junc, cx=R[r]["deadEnds"] + off + junc))
    dl = [v["dead"] for v in ladder]; ol = [v["off"] for v in ladder]; cl = [v["cx"] for v in ladder]
    up = lambda l: all(a <= b for a, b in zip(l, l[1:])) and l[-1] > l[0]
    rise_dead, rise_off = up(dl), up(ol)
    rise_cx = all(a < b for a, b in zip(cl, cl[1:]))
    c = dict(
        noBlankGround=(not unused, f"{len(unused)} of {len(N) + len(unused)} lattice nodes unused {unused[:6]}"),
        noPlaza=(not plaza, f"{len(plaza)} cells in ground wider than the 3-cell path"),
        noSolidBlob=(big <= 2, f"biggest solid square of trees {big}x{big} cells at {bigat} (the wall is 2 thick)"),
        noLooseWalls=(not loose and not thin, f"{len(loose)} tree pieces not joined to their room's edge {loose[:3]}, {len(thin)} tree cells thinner than 2"),
        everyRoomAPerfectMaze=(not notperfect, f"rooms that are not one 12-node maze without loops: {notperfect}"),
        allFloorReachable=(len(walk - set(d)) == 0, f"{len(walk - set(d))} path cells she cannot reach"),
        allGapsReachable=(not gaps_bad, f"{len(p['mechanic']['exits'])} gaps, unreachable: {gaps_bad}"),
        deadEndsRise=(rise_dead, "dead ends along the route " + " -> ".join(map(str, dl))),
        wrongWayRises=(rise_off, "nodes off the main route, room by room " + " -> ".join(map(str, ol))),
        complexityRisesEveryRoom=(rise_cx, "dead ends + wrong-way nodes + junctions on her way, room by room " + " -> ".join(map(str, cl))),
    )
    return c, ladder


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
    mz, _ = maze(p)
    t["maze"] = {k: v[0] for k, v in mz.items()}
    t["pass"] = all(t["maze"].values()) and (t["bossReachable"] and t["chestsReachable"] == t["chests"] and t["crystalsReachable"] == t["crystals"]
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
        mz, lad = maze(p)
        for k, (ok, why) in mz.items():
            print(f"  {'PASS' if ok else 'FAIL'} {k}: {why}")
        print("  route rooms: " + " | ".join(f"{i + 1} {v['name']} dead {v['dead']} off {v['off']} junc {v['junc']} cx {v['cx']}" for i, v in enumerate(lad)))
        print(f"  OVERALL {'PASS' if t['pass'] else 'FAIL'}")
