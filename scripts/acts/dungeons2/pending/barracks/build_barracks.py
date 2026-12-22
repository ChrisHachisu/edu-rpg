#!/usr/bin/env python3
"""Demon Barracks, NEW floor plans (owner, 10 Dec 2026: "the corridors are way too wide. The player will have no
challenge passing the enemies by").  PENDING: not installed; Chris sees the plans first.

Built style (right angles on the cell grid). Every guard patrols a corridor TWO cells wide (or a two-wide loop round a
solid block); the corridor walls have side alcoves (2 wide, 3 deep: the back row is out of every cone) to wait in while a guard goes by. Unguarded links
are two wide too. Rooms (arrival, stairs, crystal, vault ends) are small.

    python3 build_barracks.py [outdir]          -> demonBarracks-f1..f6.json (schema qok-floorplan-v1, no route/tests yet)
    node solve_barracks.cjs [outdir]            -> proves each floor at every grade tier, writes route/zones/tests back
    python3 preview_barracks.py [outdir] [png dir]

Every guard's beat (ticks) equals the floor's period, so the patrol closes (guard-lanterns.js seq()):
ping-pong over L tiles with pause p: 2 * (2 L + p); a loop of perimeter Q: 2 Q + 4 CORNER.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else HERE
TICK_MS = 185                                   # the live floors' 11.1 s / 60 ticks
CORNER = int(os.environ.get("CORNER", "8"))      # a loop guard stands CORNER ticks at every corner, looking at the wall, before it turns (22 Dec 2026):
                                                # it used to swing its light round the corner at once onto a child walking the other way
PARAMS = dict(coneRangeTiles=6, coneHalfAngleDeg=40, contactRadius=1, guardTicksPerTile=2, pillarsBlockLight=True,
              onSeen="battle; that guard is gone afterwards")


class Floor:
    def __init__(self, n, w, h, title, desc):
        self.n, self.w, self.h, self.title, self.desc = n, w, h, title, desc
        self.g = [["#"] * w for _ in range(h)]
        self.assets, self.guards, self.halls, self.nooks = [], [], [], []

    def rect(self, x, y, w, h, ch="."):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                assert 0 < xx < self.w - 1 and 0 < yy < self.h - 1, (self.n, xx, yy)
                self.g[yy][xx] = ch
        return self

    def hcor(self, x0, x1, y):                   # a two-wide corridor, rows y and y+1, x0..x1 inclusive
        return self.rect(x0, y, x1 - x0 + 1, 2)

    def vcor(self, x, y0, y1):                   # a two-wide corridor, columns x and x+1, y0..y1 inclusive
        return self.rect(x, y0, 2, y1 - y0 + 1)

    def nook(self, x, y, w=2, h=2):              # an alcove: a small carve off a corridor side
        self.nooks.append([[xx, yy] for yy in range(y, y + h) for xx in range(x, x + w)])
        return self.rect(x, y, w, h)

    def nookN(self, x, cy): return self.nook(x, cy - 3, 2, 3)     # alcoves 2 wide, 3 deep: the back row is out of sight
    def nookS(self, x, cy): return self.nook(x, cy + 2, 2, 3)     # (a cone looking along the corridor cannot reach it)
    def nookW(self, cx, y): return self.nook(cx - 3, y, 3, 2)
    def nookE(self, cx, y): return self.nook(cx + 2, y, 3, 2)

    def asset(self, kind, x, y, **kw):
        assert self.g[y][x] == ".", (self.n, kind, x, y, self.g[y][x])
        self.assets.append(dict(kind=kind, x=x, y=y, **kw))

    def guard(self, hall, way, mode="pingpong", pause=2, offset=0):
        a, b = way[0], way[1]
        f = [(b[0] > a[0]) - (b[0] < a[0]), (b[1] > a[1]) - (b[1] < a[1])]
        gid = len(self.guards)
        g = dict(kind="guard", x=a[0], y=a[1], id=gid, hall=hall, walkable=True, facing=f, waypoints=[list(p) for p in way],
                 mode=mode, pauseTicks=pause if mode == "pingpong" else CORNER, offsetTicks=offset, ticksPerTile=2)
        for p in way: assert self.g[p[1]][p[0]] == ".", (self.n, "guard", p)
        self.guards.append(g)
        return g

    def hall(self, hid, rect, typ, name, vault=False, guards=1):
        self.halls.append(dict(hall=hid, type=typ, typeName=name, vault=vault, guards=guards, rect=list(rect)))

    def beat(self, g):
        w = g["waypoints"]; pts = w + ([w[0]] if g["mode"] == "loop" else [])
        tiles = sum(abs(pts[i + 1][0] - pts[i][0]) + abs(pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1))
        legs = len(pts) - 1
        return 2 * (2 * tiles + g["pauseTicks"] * legs) if g["mode"] == "pingpong" else 2 * tiles + g["pauseTicks"] * legs

    def plan(self):
        beats = sorted({self.beat(g) for g in self.guards})
        assert len(beats) == 1, (self.n, "every guard's beat must equal the period", beats)
        period = beats[0]
        rows = ["".join(r) for r in self.g]
        return {
            "schema": "qok-floorplan-v1", "dungeonId": "demonBarracks", "floor": self.n, "totalFloors": 6,
            "width": self.w, "height": self.h, "cellPx": 48, "name": "Demon Barracks", "act": 4,
            "title": self.title, "description": self.desc,
            "legend": {"#": "solid rock or wall", ".": "floor", "p": "pillar (solid, blocks light)"},
            "rows": rows, "assets": self.assets + self.guards,
            "zones": [dict(kind="alcove", id=f"n{i}", cells=c) for i, c in enumerate(self.nooks)] + [dict(kind="guardCorridor", id=h["hall"], rect=h["rect"], vault=h["vault"]) for h in self.halls],
            "mechanic": {"id": "guard-lanterns", "params": dict(PARAMS, periodTicks=period, periodSec=round(period * TICK_MS / 1000, 2)), "halls": self.halls},
            "route": [], "tests": {}, "pending": {"note": "r6 planB 10 Dec 2026: two-wide guard corridors with alcoves; not installed", "style": "built"},
        }


def f1():
    F = Floor(1, 48, 26, "One guard", "One guard walks the long corridor to the stairs and back. Slip in behind it, wait in an alcove while it turns and passes, then go on behind its back. Two chests need no sneaking.")
    F.rect(3, 14, 8, 7)                                  # arrival room
    F.vcor(6, 21, 23); F.asset("mouth", 6, 23, side="down")
    F.vcor(4, 9, 13); F.asset("chest", 4, 9)             # a chest up a short stub
    F.hcor(11, 36, 15)                                   # the guard corridor (rows 15-16)
    F.nookN(17, 15); F.nookN(23, 15); F.nookS(20, 15)
    F.rect(37, 11, 8, 9)                                 # stairs room
    F.asset("stairsNext", 42, 12); F.asset("save", 38, 18)
    F.vcor(40, 20, 22); F.rect(38, 22, 6, 2); F.asset("chest", 43, 23)
    F.guard("c1", [(13, 16), (27, 16)])                  # 14 tiles, pause 2 -> 60
    F.hall("c1", (11, 12, 36, 19), "A", "one guard, along the corridor")
    return F


def f2():
    F = Floor(2, 56, 32, "The first vault", "The same kind of corridor on the way down, and a vault corridor off to the side: go in past its guard, open the chest at the far end, and come back out.")
    F.rect(4, 5, 8, 7); F.asset("stairsPrev", 7, 6)      # arrival room
    F.hcor(12, 37, 8)                                    # guard corridor (rows 8-9)
    F.nookN(25, 8); F.nookN(31, 8); F.nookS(28, 8)
    F.rect(38, 5, 9, 8)                                  # middle room
    F.vcor(41, 13, 19); F.rect(38, 20, 10, 8); F.asset("stairsNext", 44, 25)
    F.vcor(6, 12, 17)                                    # the vault: down from the arrival room
    F.hcor(6, 33, 18)                                    # vault corridor (rows 18-19), guard
    F.nookS(19, 18); F.nookS(25, 18); F.nookN(22, 18)
    F.rect(34, 16, 3, 6); F.asset("chest", 35, 17)
    F.asset("chest", 46, 6)
    F.guard("c1", [(21, 9), (35, 9)])
    F.guard("v1", [(15, 18), (29, 18)], offset=17)
    F.hall("c1", (12, 5, 37, 12), "A", "one guard, along the corridor")
    F.hall("v1", (6, 15, 36, 22), "A", "one guard, along the corridor", vault=True)
    return F


def f3():
    F = Floor(3, 66, 32, "Two guards", "A long corridor with two guards, each walking its own half on opposite beats; a side room in the middle to catch your breath. A checkpoint crystal follows. One vault.")
    F.rect(3, 5, 7, 7); F.asset("stairsPrev", 6, 6)
    F.hcor(10, 57, 8)                                    # the long corridor (rows 8-9)
    F.nookN(21, 8); F.nookS(24, 8); F.nookN(43, 8); F.nookS(46, 8)
    F.rect(31, 3, 5, 5)                                  # middle side room (north)
    F.rect(58, 5, 5, 8); F.asset("save", 60, 11)
    F.vcor(59, 13, 20); F.rect(56, 21, 7, 6); F.asset("stairsNext", 61, 22)
    F.vcor(32, 10, 15)                                   # vault: south from the middle
    F.hcor(14, 33, 16)
    F.nookS(22, 16); F.nookN(26, 16)
    F.rect(9, 14, 5, 6); F.asset("chest", 10, 15)
    F.asset("chest", 4, 10)
    F.guard("c1", [(16, 9), (29, 9)], pause=4)
    F.guard("c2", [(51, 9), (38, 9)], pause=4, offset=30)
    F.guard("v1", [(30, 17), (19, 17)], pause=8)         # 11 tiles, pause 8 -> 60
    F.hall("c1", (10, 5, 30, 12), "B", "two guards, along the corridor")
    F.hall("c2", (36, 5, 57, 12), "B", "two guards, along the corridor")
    F.hall("v1", (14, 13, 33, 20), "A", "one guard, along the corridor", vault=True)
    return F


def f4():
    F = Floor(4, 78, 42, "A guard who walks toward you", "First a corridor with one guard. Then a long corridor down which a guard walks straight at you: duck into the bays along both walls. The vault has two guards.")
    F.rect(3, 4, 7, 7); F.asset("stairsPrev", 6, 5)
    F.hcor(10, 35, 7)
    F.nookN(22, 7); F.nookN(28, 7); F.nookS(25, 7)
    F.rect(36, 4, 8, 7)                                  # hinge room
    F.vcor(39, 11, 33)                                   # the long corridor south (columns 39-40); its guard walks north, at her
    F.nookW(39, 17); F.nookW(39, 25); F.nookE(39, 21)
    F.rect(36, 34, 9, 6); F.asset("stairsNext", 42, 35)
    F.hcor(44, 70, 7)                                    # vault: east of the hinge room, two guards, each on its own stretch
    F.nookS(48, 7); F.nookN(49, 7); F.nookN(56, 7); F.nookS(62, 7); F.nookN(63, 7)   # two cells in from each beat end, on the side its about-turn does not sweep
    F.rect(71, 5, 4, 6); F.asset("chest", 73, 6)
    F.asset("chest", 4, 9)
    F.guard("c1", [(18, 8), (32, 8)])
    F.guard("c2", [(40, 29), (40, 15)])                  # starts at the south end, walking north: toward her
    F.guard("v1", [(46, 8), (52, 8)], pause=18)          # 6 tiles, pause 18 -> 60
    F.guard("v2", [(66, 7), (60, 7)], pause=18, offset=0)    # v1 and v2 walk apart and together: the middle is safe while they walk apart
    F.hall("c1", (10, 4, 35, 11), "A", "one guard, along the corridor")
    F.hall("c2", (36, 11, 43, 33), "C", "one guard, toward you")
    F.hall("v1", (44, 4, 70, 11), "B", "two guards, along the corridor", vault=True, guards=2)
    return F


def f5():
    F = Floor(5, 58, 38, "Round the block", "Two guards walk round a block, half a lap apart: step in behind one, follow it round, wait in an alcove when you must. A crystal sits between the two halls.")
    F.rect(3, 4, 7, 7); F.asset("stairsPrev", 6, 5)
    F.hcor(10, 31, 7)                                    # first: one guard corridor
    F.nookN(21, 7); F.nookS(24, 7)
    F.rect(32, 4, 6, 7); F.asset("save", 36, 9)
    F.vcor(34, 11, 14)
    # the loop: a two-wide ring round a solid block; lanes x 27..44, y 15..28
    F.hcor(26, 45, 15); F.hcor(26, 45, 27); F.vcor(26, 15, 28); F.vcor(44, 15, 28)
    F.nookW(26, 20); F.nookE(44, 21); F.nookS(30, 27); F.nookS(39, 27)
    F.vcor(35, 29, 31); F.rect(33, 32, 6, 4); F.asset("stairsNext", 37, 33)
    F.asset("chest", 4, 9)
    F.vcor(5, 11, 20); F.rect(3, 21, 6, 4); F.asset("chest", 4, 23)
    loop = [(27, 16), (44, 16), (44, 27), (27, 27)]
    F.guard("c1", [(17, 8), (29, 8)], pause=8)
    F.guard("d1", loop, mode="loop", offset=0)
    F.guard("d2", loop, mode="loop", offset=0)
    F.hall("c1", (10, 4, 31, 11), "A", "one guard, along the corridor")
    F.hall("d1", (23, 15, 47, 30), "D", "two guards, round the block", guards=2)
    return F


def f6():
    F = Floor(6, 60, 32, "War General Malachar", "One last circling block, a crystal, then War General Malachar. A two-guard vault is off the first room.")
    F.rect(3, 4, 7, 7); F.asset("stairsPrev", 6, 5)
    F.hcor(10, 19, 7)
    F.hcor(20, 39, 5); F.hcor(20, 39, 14); F.vcor(20, 5, 15); F.vcor(38, 5, 15)   # loop round a block
    F.nookN(26, 5); F.nookN(32, 5); F.nookS(26, 14); F.nookS(32, 14)
    F.hcor(40, 42, 9); F.rect(43, 5, 6, 9); F.asset("save", 44, 12)
    F.hcor(49, 50, 7); F.rect(51, 4, 6, 8); F.asset("boss", 54, 6, id="warGeneralMalachar")
    F.vcor(5, 11, 20); F.hcor(5, 38, 21)                  # vault: south of the first room, two guards
    F.nookS(12, 21); F.nookN(17, 21); F.nookS(26, 21); F.nookN(31, 21)
    F.rect(39, 19, 5, 6); F.asset("chest", 42, 20)
    F.asset("chest", 4, 9)
    loop = [(21, 6), (38, 6), (38, 14), (21, 14)]
    F.guard("d1", loop, mode="loop", offset=0)
    F.guard("d2", loop, mode="loop", offset=0)
    F.guard("v1", [(9, 22), (21, 22)], pause=26)
    F.guard("v2", [(36, 21), (24, 21)], pause=26, offset=50 + 2 * CORNER)   # half a period, as the loop guards
    F.hall("d1", (20, 2, 40, 18), "D", "two guards, round the block", guards=2)
    F.hall("v1", (5, 18, 38, 25), "B", "two guards, along the corridor", vault=True, guards=2)
    return F


def tune(F):
    """Make every guard's beat the same length: a loop guard sets the period; ping-pong pauses absorb the rest."""
    loops = [g for g in F.guards if g["mode"] == "loop"]
    if loops:
        per = F.beat(loops[0])
        for g in loops:
            assert F.beat(g) == per
        for i, g in enumerate(loops):                    # the loop guards spread evenly round the loop
            g["offsetTicks"] = (per * i) // len(loops)
            pos = None
        for g in F.guards:
            if g["mode"] == "pingpong":
                w = g["waypoints"]; L = abs(w[1][0] - w[0][0]) + abs(w[1][1] - w[0][1])
                rest = per // 2 - 2 * L
                assert rest >= 0 and per % 2 == 0, (F.n, g["id"], per, L)
                g["pauseTicks"] = rest
    for g in F.guards:                                   # the plan's guard starts where its beat starts at offset
        pass
    return F


def place_start(F, plan):
    """x, y and facing of a guard = its beat at tick 0 (the module computes seq; the plan's x/y/facing must agree)."""
    per = plan["mechanic"]["params"]["periodTicks"]
    for a in plan["assets"]:
        if a["kind"] != "guard": continue
        s = seq(a, per)[0]
        a["x"], a["y"], a["facing"] = s[0], s[1], [s[2], s[3]]
    return plan


def seq(g, P):                                    # guard-lanterns.js seq(), in Python
    sg = lambda v: (v > 0) - (v < 0)
    way = [tuple(p) for p in g["waypoints"]]; pts = way[:] + ([way[0]] if g["mode"] == "loop" else [])
    legs = [dict(a=pts[i], d=(sg(pts[i + 1][0] - pts[i][0]), sg(pts[i + 1][1] - pts[i][1])), n=abs(pts[i + 1][0] - pts[i][0]) + abs(pts[i + 1][1] - pts[i][1])) for i in range(len(pts) - 1)]
    out = []
    def run(ls):
        for l in ls:
            for j in range(l["n"]):
                for r in range(g.get("ticksPerTile", 2)): out.append((l["a"][0] + l["d"][0] * j, l["a"][1] + l["d"][1] * j, l["d"][0], l["d"][1]))
            for r in range(g.get("pauseTicks", 0)): out.append((l["a"][0] + l["d"][0] * l["n"], l["a"][1] + l["d"][1] * l["n"], l["d"][0], l["d"][1]))
    run(legs)
    if g["mode"] == "pingpong":
        back = [dict(a=(l["a"][0] + l["d"][0] * l["n"], l["a"][1] + l["d"][1] * l["n"]), d=(-l["d"][0], -l["d"][1]), n=l["n"]) for l in reversed(legs)]
        run(back)
    n = len(out)
    return [out[(i + g.get("offsetTicks", 0)) % n] for i in range(P)]


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for mk in (f1, f2, f3, f4, f5, f6):
        F = tune(mk())
        p = place_start(F, F.plan())
        path = os.path.join(OUT, f"demonBarracks-f{F.n}.json")
        json.dump(p, open(path, "w"), indent=1)
        print(path, p["width"], "x", p["height"], "period", p["mechanic"]["params"]["periodTicks"], "guards", len(F.guards))
