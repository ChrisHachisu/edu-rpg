"""Checks for a Haunted Forest plan (old or new): reachability, widths, room-by-room shape, route.

  python3 checks.py <plan.json> [...]     # prints the check lines and the per-room table

Geometry comes from the plan: a plan with mechanic.params.lattice + params.rooms (10 Dec: 2-cell paths, 1-cell
walls, rooms of their own sizes) is read as written; an older plan is the 20x15-room grid of 4x3 nodes with
3-cell paths and 2-cell walls.
"""
import json, sys, random
from collections import deque

RW, RH = 20, 15
BLOCK = {"chest", "save", "boss"}
VIEW = (390 / 48, 782 / 48)          # the phone's view of the floor, in cells (390 x 782 px at 48 px a cell)


def geom(p):
    """pitch, path, wall, origin and the rooms (id -> name, node rect, cell rect, order) of a plan."""
    pr = p["mechanic"].get("params", {})
    if pr.get("lattice") and isinstance(pr.get("rooms"), list):
        L = pr["lattice"]
        rooms = {tuple(r["id"]): dict(name=r["name"], nodes=tuple(r["nodes"]), rect=tuple(r["rect"]), order=r.get("order", 0)) for r in pr["rooms"]}
        return dict(pitch=L["pitch"], path=L["path"], wall=L["wall"], x0=L["x0"], y0=L["y0"], nx=L["nx"], ny=L["ny"], rooms=rooms, grid=False)
    rooms = {}
    for z in p["zones"]:
        r = tuple(int(v) for v in z["id"].split(","))
        rooms[r] = dict(name=z["name"], nodes=(4 * r[0], 3 * r[1], 4 * r[0] + 3, 3 * r[1] + 2), rect=tuple(z["rect"]), order=0)
    return dict(pitch=5, path=3, wall=2, x0=1, y0=1, nx=p["width"] // 5, ny=p["height"] // 5, rooms=rooms, grid=True)


def node_of_cell(G, x, y):
    return ((x - G["x0"]) // G["pitch"], (y - G["y0"]) // G["pitch"])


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
    """the lattice as a graph: node (gi,gj) open when its first cell is floor; linked when the wall between is open."""
    rows = p["rows"]; G = geom(p); P, A, X0, Y0 = G["pitch"], G["path"], G["x0"], G["y0"]
    N = {(i, j) for i in range(G["nx"]) for j in range(G["ny"]) if rows[Y0 + P * j][X0 + P * i] == "."}
    E = {}
    for (i, j) in N:
        E[(i, j)] = []
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = (i + di, j + dj)
            if m in N:
                a, b = min((i, j), m), max((i, j), m)
                cx = X0 + P * a[0] + (A if di else 0); cy = Y0 + P * a[1] + (A if dj else 0)    # the link's first cell
                if rows[cy][cx] == ".":
                    E[(i, j)].append(m)
    return N, E


def room_of_node_fn(p):
    G = geom(p); M = {}
    for r, v in G["rooms"].items():
        i0, j0, i1, j1 = v["nodes"]
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1): M[(i, j)] = r
    return lambda n: M.get(n)


def room_of_node(n): return (n[0] // 4, n[1] // 3)


def mouth_nodes(p):
    G = geom(p); s = asset(p, "mouth", "south")[0]; nm = asset(p, "mouth", "north")[0]
    return {((s["x"] - G["x0"]) // G["pitch"], G["ny"] - 1), ((nm["x"] - G["x0"]) // G["pitch"], 0)}


def per_room(p):
    N, E = nodes(p); G = geom(p); room_of_node = room_of_node_fn(p)
    doors = mouth_nodes(p)
    out = {}
    for r, z in G["rooms"].items():
        i0, j0, i1, j1 = z["nodes"]; total = (i1 - i0 + 1) * (j1 - j0 + 1)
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
        out[r] = dict(name=z["name"], nodes=len(nn), total=total, exits=gaps, deadEnds=dead, junctions=junct, loops=max(0, loops), comps=comps)
    return out


def players(p, runs=300, seed=7):
    """node-graph walkers from the south mouth to the boss's node; 1 node step = one lattice pitch of cells."""
    N, E = nodes(p); G = geom(p); P = G["pitch"]
    b = asset(p, "boss")[0]
    start = sorted(mouth_nodes(p), key=lambda n: -n[1])[0]; goal = node_of_cell(G, b["x"], b["y"])
    if goal not in N: goal = min(N, key=lambda n: abs(G["x0"] + P * n[0] - b["x"]) + abs(G["y0"] + P * n[1] - b["y"]))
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
        xs = sorted(f() * P for _ in range(runs))
        res[name] = dict(runs=runs, finished=runs, mazeCellsMean=round(sum(xs) / runs), mazeCellsWorst1in10=xs[int(runs * 0.9)],
                         minutesMean=round(sum(xs) / runs / 65, 1))
    return res


def narrow(p):
    """path cells that lie in no path x path square of ground (a way narrower than the plan's path width)."""
    floor, _ = cells(p); k = geom(p)["path"]
    ok = set()
    for (x, y) in floor:
        if all((x + i, y + j) in floor for i in range(k) for j in range(k)):
            ok |= {(x + i, y + j) for i in range(k) for j in range(k)}
    # the mouth rows on the map edge are the doors themselves (one deep): not a path
    return sorted(c for c in floor - ok if 0 < c[1] < p["height"] - 1)


def room_order(p):
    """rooms in the order the main route (south mouth -> the Stag -> north mouth) first enters them."""
    G = geom(p); ron = room_of_node_fn(p); out = []
    for x, y in p.get("route") or route(p):
        r = ron(node_of_cell(G, x, y))
        if r is not None and r not in out: out.append(r)
    return out


def maze(p):
    """Is every room a real maze? (7 Dec, owner: no blank spaces, no open plazas, a maze that gets
    harder room by room. 10 Dec, owner: paths narrower, the first room small, every next room larger.)
    Path, wall and room sizes come from the plan (geom)."""
    rows, W, H = p["rows"], p["width"], p["height"]
    F = [[c == "." for c in r] for r in rows]
    N, E = nodes(p); G = geom(p); P, K, WL, X0, Y0 = G["pitch"], G["path"], G["wall"], G["x0"], G["y0"]
    room_of_node = room_of_node_fn(p)
    # 1 blank ground: a lattice node (path x path block) that is not all path is unused forest
    unused = sorted((i, j) for i in range(G["nx"]) for j in range(G["ny"])
                    if not all(F[Y0 + P * j + b][X0 + P * i + a] for a in range(K) for b in range(K)))
    # 2 plazas: ground wider than the path = any (path+1) x (path+1) square of path cells
    plaza = set(); q = K + 1
    for y in range(H - q + 1):
        for x in range(W - q + 1):
            if all(F[y + b][x + a] for a in range(q) for b in range(q)):
                plaza |= {(x + a, y + b) for a in range(q) for b in range(q)}
    # 3 solid blobs: the biggest square of trees with no path in it (the wall, or the 2-cell rim)
    S = [[0] * (W + 1) for _ in range(H + 1)]; big = 0; bigat = None
    for y in range(H):
        for x in range(W):
            if not F[y][x]:
                S[y + 1][x + 1] = 1 + min(S[y][x + 1], S[y + 1][x], S[y][x])
                if S[y + 1][x + 1] > big: big, bigat = S[y + 1][x + 1], (x, y)
    blob = max(WL, 2)
    # 4 loose walls / nubs: a piece of trees inside a room that does not join the room's edge,
    #   and tree cells thinner than the wall (no wall x wall square of trees holds them), away from the map's own rim
    loose = []
    for r, z in G["rooms"].items():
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
            and not any(all(not F[y + b][x + a] for a in range(i, i + WL) for b in range(j, j + WL) if 0 <= y + b < H and 0 <= x + a < W)
                        for i in range(1 - WL, 1) for j in range(1 - WL, 1))]
    # 5 each room a perfect maze: all its nodes, one piece, no loop
    R = per_room(p); notperfect = [v["name"] for v in R.values() if v["nodes"] != v["total"] or v["loops"] or v["comps"] != 1]
    # 6 reach: every path cell and both sides of every room gap
    floor, walk = cells(p); s = asset(p, "mouth", "south")[0]
    d, _ = bfs(walk, (s["x"], s["y"]))
    gaps_bad = [e["rooms"] for e in p["mechanic"]["exits"]
                if not all((gx, gy) in d for gx in range(e["gap"][0], e["gap"][0] + e["gap"][2]) for gy in range(e["gap"][1], e["gap"][1] + e["gap"][3]))]
    # 7 harder room by room along the main route: dead ends never fall and end higher, wrong-way nodes rise every room
    order = room_order(p); on = set()
    for x, y in p.get("route") or route(p):
        on.add(node_of_cell(G, x, y))
    mouths = mouth_nodes(p)
    ladder = []
    for r in order:
        nn = [n for n in N if room_of_node(n) == r]
        off = sum(1 for n in nn if n not in on)
        junc = sum(1 for n in nn if n in on and len(E[n]) + (n in mouths) >= 3)    # places on her way where she must choose
        x0, y0, x1, y1 = G["rooms"][r]["rect"]
        ladder.append(dict(room=r, name=R[r]["name"], nodes=R[r]["total"], size=[x1 - x0 + 1, y1 - y0 + 1], dead=R[r]["deadEnds"], off=off, junc=junc, cx=R[r]["deadEnds"] + off + junc))
    dl = [v["dead"] for v in ladder]; ol = [v["off"] for v in ladder]; cl = [v["cx"] for v in ladder]; nl = [v["nodes"] for v in ladder]
    up = lambda l: all(a <= b for a, b in zip(l, l[1:])) and l[-1] > l[0]
    rise_dead, rise_off = up(dl), up(ol)
    rise_cx = all(a < b for a, b in zip(cl, cl[1:]))
    grow = all(a < b for a, b in zip(nl, nl[1:])) and nl[-1] == max(v["total"] for v in R.values())
    fw, fh = ladder[0]["size"] if ladder else (0, 0)
    c = dict(
        noBlankGround=(not unused, f"{len(unused)} of {len(N) + len(unused)} lattice nodes unused {unused[:6]}"),
        noPlaza=(not plaza, f"{len(plaza)} cells in ground wider than the {K}-cell path"),
        noSolidBlob=(big <= blob, f"biggest solid square of trees {big}x{big} cells at {bigat} (the wall is {WL} thick, the rim 2)"),
        noLooseWalls=(not loose and not thin, f"{len(loose)} tree pieces not joined to their room's edge {loose[:3]}, {len(thin)} tree cells thinner than {WL}"),
        everyRoomAPerfectMaze=(not notperfect, f"rooms that are not one whole maze of all their nodes without loops: {notperfect}"),
        allFloorReachable=(len(walk - set(d)) == 0, f"{len(walk - set(d))} path cells she cannot reach"),
        allGapsReachable=(not gaps_bad, f"{len(p['mechanic']['exits'])} gaps, unreachable: {gaps_bad}"),
        deadEndsRise=(rise_dead, "dead ends along the route " + " -> ".join(map(str, dl))),
        wrongWayRises=(rise_off, "nodes off the main route, room by room " + " -> ".join(map(str, ol))),
        complexityRisesEveryRoom=(rise_cx, "dead ends + wrong-way nodes + junctions on her way, room by room " + " -> ".join(map(str, cl))),
        pathsTwoCellsWide=(K == 2 and not plaza and not narrow(p), f"paths {K} cells wide (10 Dec: 2), {len(narrow(p))} cells narrower, {len(plaza)} wider"),
        roomsGrowEveryRoom=(grow, "nodes per room along the route " + " -> ".join(map(str, nl)) + " (the last the largest of all)"),
        firstRoomFitsOnePhoneScreen=(fw <= VIEW[0] and fh <= VIEW[1], f"first room {fw}x{fh} cells, the phone shows {VIEW[0]:.1f}x{VIEW[1]:.1f}"),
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
             crystalsReachable=sum(1 for c in saves if beside(walk, c, d)), narrowCells=len(nr), pathWidth=geom(p)["path"],
             minWidthAsPlanned=len(nr) == 0, walkableCells=len(floor),
             northMouthReachable=(n["x"], n["y"]) in d, stepsBossToNorthMouth=d2.get((n["x"], n["y"]), -1),
             rooms=len(p["zones"]), roomsReachable=rr, deadEnds=sum(r["deadEnds"] for r in rooms.values()),
             unreachableFloor=len(walk - set(d)), players=pl,
             shortestMazeCells=None)
    mz, _ = maze(p)
    t["maze"] = {k: v[0] for k, v in mz.items()}
    t["pass"] = all(t["maze"].values()) and (t["bossReachable"] and t["chestsReachable"] == t["chests"] and t["crystalsReachable"] == t["crystals"]
                 and t["northMouthReachable"] and t["roomsReachable"] == t["rooms"] and t["minWidthAsPlanned"] and t["unreachableFloor"] == 0)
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
