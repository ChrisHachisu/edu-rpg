"""Shared paths and the per-dungeon art table for the AUTHORED Acts 2-5 dungeons (track E1).

plan JSON (qok-floorplan-v1)  ->  render_plan.py  ->  <work>/art/<floor>-{material.webp,walk.png,over.webp,art.json}
                              ->  export_runtime.py -> public/acts-dungeons/{manifest.json,<dungeon>/...}

Nothing here is hand work: a layout tweak is `render_plan.py <floor>` + `export_runtime.py`.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
SCRIPTS = os.path.join(ROOT, "scripts")
PLANS = os.environ.get("D2_PLANS", "/home/user/work/plans/out")
CODEX = os.environ.get("D2_CODEX", "/home/user/work/codex/out")
WORK = os.environ.get("D2_WORK", "/home/user/work/e1")
MATROOT = os.path.join(WORK, "materials")
ART = os.path.join(WORK, "art")
PUBLIC = os.path.join(ROOT, "public", "acts-dungeons")
CELL = 48

for p in (HERE, SCRIPTS):
    if p not in sys.path:
        sys.path.insert(0, p)

# terrain chars a hero can stand on with no mechanic state (SCHEMA.md)
WALKABLE = set(".=gtzqh")

# One entry per dungeon the art pipeline knows. `hazards` maps a terrain char to how it is PAINTED
# (collision always follows the painted edge). A dungeon missing here cannot be rendered yet.
#   lava   molten pool from the sheet's accent quadrant, crust rim, glow on what stands near it
#   chasm  a drop: cliff face under the north lip, dark below
#   pillar a standing rock column on one cell (base in the floor picture, top in the over layer)
DUNGEONS = {
    "emberMines": dict(
        act=4, sheet="mat-ember-mine", theme="ember mine",
        target={"floor": (122, 88, 70), "wall": (44, 28, 26)},
        # E2: the glowing pebbles read busy. Measured against Obsidian's calm floor the grain was no
        # stronger; the colour spread was 2.6x. So the specks lose their own hue (floor_sat) and the
        # pebble band is turned down (floor_coarse); the lava keeps the sheet's full fire.
        hazards={"l": "lava"}, glow=(255, 120, 36), top_accent=0.0, floor_calm=0.40, floor_soft=0.9, floor_sat=0.10, floor_coarse=0.42),
    "obsidianCavern": dict(
        act=4, sheet="mat-obsidian", theme="obsidian cavern",
        target={"floor": (108, 104, 122), "wall": (34, 28, 50)},
        hazards={"_": "chasm", "p": "pillar"}, void=(10, 6, 20), top_accent=0.30, floor_calm=0.34, floor_soft=1.0),
    # mine-carts. Rails are part of the picture: '=' on the ground (open), '+' on a timber trestle
    # over the chasm (closed; the cart carries her across, so it is a declared link).
    "ironMine": dict(
        act=2, sheet="mat-iron-mine", theme="timbered iron mine",
        target={"floor": (126, 110, 86), "wall": (42, 36, 32)},
        hazards={"_": "chasm", "+": "chasm"}, void=(8, 7, 9), top_accent=0.0, floor_calm=0.50, floor_soft=0.8,
        rails="=+", trestle="+", links="+"),
    # slide-ice. '~' is ice she slides on: open in the mask, painted from the sheet's ice quadrant.
    # 'o' frosted rocks stand on the ice: painted boulders, closed.
    "frozenLake": dict(
        act=2, sheet="mat-ice", theme="frozen lake",
        target={"floor": (172, 190, 216), "wall": (40, 86, 132)},
        hazards={"o": "boulder"}, surfaces={"~": dict(tex="accent", calm=0.50, target=(88, 150, 206), sheen=26.0, rim=0.30)},
        open="~", boulder_frost=0.85, boulder_tint=1.25, top_accent=0.0, floor_calm=0.50, floor_soft=0.8),
    # gust-walkways. A tower: '_' the drop inside it and '^' the sky round it are both open air.
    "stormNest": dict(
        act=2, sheet="mat-tower-sky", theme="sky tower",
        target={"floor": (160, 150, 128), "wall": (86, 94, 112)},
        hazards={"_": "chasm", "^": "chasm"}, void_style="sky", sky=((112, 152, 200), (228, 238, 248)),
        cliff=0.95, cliff_gain=1.9, top_accent=0.0, floor_calm=0.60, floor_soft=0.6,
        built_diag=True),                            # owner 7 Dec: the octagon ring keeps 8 sides, straight 45 degree walls
    "shadowCave": dict(
        act=2, sheet="mat-shadow-cave", theme="shadow cave",
        target={"floor": (98, 84, 120), "wall": (30, 24, 44)},
        top_accent=0.22, floor_calm=0.40, floor_soft=0.8),
    # forest-rooms. The "rock" is trees: root-and-trunk walls with fern and mist on their tops.
    # Act 1 on the new system (owner 11 Dec: "update all dungeons to the approved new version").
    # Sheets: design/act1-dungeon-interiors/materials/<id>/ (already quilted); Crystal Cave = the
    # approved mat-crystalCave-v2 try2 (review2-art 38348bb). Plans: pending/act1/.
    "sunkenCellar": dict(
        act=1, sheet="mat-sunken-cellar", theme="sunken cellar", built=True,
        target={"floor": (138, 121, 92), "wall": (68, 69, 68)},
        top_accent=0.0, floor_calm=0.45, floor_soft=0.8),
    "whisperingWoodsCave": dict(
        act=1, sheet="mat-woods-cave", theme="whispering woods cave",
        target={"floor": (114, 88, 59), "wall": (59, 42, 29)},
        top_accent=0.30, floor_calm=0.45, floor_soft=0.8),
    "coastalReef": dict(
        act=1, sheet="mat-coastal-reef", theme="tidal coral reef",
        target={"floor": (166, 162, 137), "wall": (69, 66, 63)},
        hazards={"w": "water"}, top_accent=0.20, floor_calm=0.45, floor_soft=0.8),
    "mistyGrotto": dict(
        act=1, sheet="mat-misty-grotto", theme="misty grotto",
        target={"floor": (78, 80, 80), "wall": (35, 37, 40)},
        top_accent=0.15, floor_calm=0.40, floor_soft=0.8),
    "crystalCave": dict(
        act=1, sheet="mat-crystalCave-v2", theme="crystal cave",
        target={"floor": (135, 145, 205), "wall": (60, 68, 120)},
        top_accent=0.45, floor_calm=0.45, floor_soft=0.8),
    "hauntedForest": dict(
        act=2, sheet="mat-forest-maze", theme="haunted forest",
        target={"floor": (116, 92, 64), "wall": (30, 38, 26)},
        top_accent=0.55, floor_calm=0.45, floor_soft=0.8, floor_sat=0.60, floor_coarse=0.70,
        keep_walls=True),                            # a maze: Act 1's neck pass may not open a plan wall (owner 7 Dec)
    # glyph-plates. Each plate zone is a blank stone slab let into the floor; glyphs are the module's.
    "desertTomb": dict(
        act=3, sheet="mat-desertTomb-v2", theme="desert tomb",   # review4 v2 try1 (floor flags + painted tiles below)
        # owner 7 Dec: "Walls need to be lighter and closer to the floor tile color". The wall is
        # graded to a pale sand just under the floor's value, its lighting falloff lifted
        # (wall_light), a firmer dark line where a wall top meets the floor (edge_dark) so it
        # still reads as wall. The unreachable rock behind stays dark (deep_tone): it frames the tomb.
        target={"floor": (186, 150, 96), "wall": (162, 128, 80)},
        # owner 10 Dec: walls "more realistic, more depth": review4 v2 try1 painted face/top/rubble tiles
        # (design/codex-jobs/review4/out/desertTomb-v2-built-tiles), copied over the quilted set.
        wall_light=0.25, face_dark=0.38, edge_dark=0.70, deep_tone=0.18,
        tiles="design/codex-jobs/review4/out/desertTomb-v2-built-tiles",
        plate_zones=("glyphPlate",), top_accent=0.0, floor_calm=0.55, floor_soft=0.6),
    "banditHideout": dict(
        # owner 10 Dec: "looks like a mine rather than a cave" -> review4 natural cave sheet (try2, Chris OK).
        act=3, sheet="mat-banditHideout-cave", theme="bandit hideout",
        target={"floor": (130, 100, 66), "wall": (46, 33, 24)},
        top_accent=0.0, floor_calm=0.42, floor_soft=1.0),
    # cracked-walls. 'x' is a wall until the module breaks it (closed, painted as wall, a declared
    # link); 'h' is the floor of the room behind it (open).
    "scorchedRuins": dict(
        act=3, sheet="mat-scorched-ruin", theme="scorched ruins",
        target={"floor": (124, 110, 100), "wall": (44, 31, 29)},
        rock="x", links="x", top_accent=0.18, floor_calm=0.50, floor_soft=0.8),
    # crust-bridges. 'c' is painted as the lava it is when the crust is gone (closed); the module
    # draws the crust and opens it, so it is a declared link.
    "magmaTunnels": dict(
        act=4, sheet="mat-lava", theme="magma tunnels",
        target={"floor": (112, 94, 90), "wall": (40, 27, 28)},
        hazards={"l": "lava", "c": "lava"}, links="c", glow=(255, 110, 30), top_accent=0.0, floor_calm=0.45, floor_soft=0.9),
    # lava-channels. 't' troughs are plain floor (the module draws them); 'm' molds are lava until
    # the module fills them with iron (closed, a declared link).
    "volcanicForge": dict(
        act=4, sheet="mat-volcanic-forge", theme="volcanic forge",
        target={"floor": (118, 102, 94), "wall": (52, 31, 23)},
        hazards={"l": "lava", "m": "lava"}, links="m", glow=(255, 130, 40), top_accent=0.0, floor_calm=0.50, floor_soft=0.7),
    "demonBarracks": dict(
        act=4, sheet="mat-demon-barracks", theme="demon barracks",
        target={"floor": (106, 94, 88), "wall": (52, 27, 25)},
        hazards={"p": "pillar"}, top_accent=0.0, floor_calm=0.50, floor_soft=0.7),
    # push-ice. '~' is the puzzle chambers' ice floor (she walks on it; open); 'o' stop crystals are
    # painted frosted rocks (closed); 'w' is water until the module slides a block into it (link).
    "frostfallCavern": dict(
        act=5, sheet="mat-frost-crystal", theme="frostfall cavern",
        target={"floor": (160, 184, 216), "wall": (42, 74, 116)},
        hazards={"o": "boulder", "w": "water"}, surfaces={"~": dict(tex="accent", calm=0.50, target=(104, 164, 212), sheen=24.0, rim=0.30)},
        open="~", links="w", boulder_frost=0.55, boulder_tint=1.35, top_accent=0.0, floor_calm=0.50, floor_soft=0.8),
    # storm-terrace. A tower in a storm: '_' and '^' are dark cloud; 'z' terraces are plain floor.
    "stormreachSpire": dict(
        act=5, sheet="mat-tower-storm", theme="storm spire",
        target={"floor": (122, 116, 108), "wall": (40, 46, 56)},
        hazards={"_": "chasm", "^": "chasm"}, void_style="sky", sky=((30, 36, 54), (104, 112, 134)),
        cliff=0.95, cliff_gain=1.9, top_accent=0.0, floor_calm=0.50, floor_soft=0.7,
        built_diag=True),                            # the same octagon ring as Storm Nest
    "sunkenTempleDungeon": dict(
        act=5, sheet="mat-sunken-temple", theme="sunken temple",
        target={"floor": (98, 114, 92), "wall": (32, 50, 46)},
        top_accent=0.0, floor_calm=0.34, floor_soft=0.9, floor_sat=0.7, floor_coarse=0.75,
        hazards={"P": "pillar"}, posts="P"),         # the maze's free-standing 2x2 wall posts stand as piers
    # matching-portals. Portals are the module's sprites on plain floor; a pair is a declared link.
    "twilightDungeon": dict(
        act=5, sheet="mat-twilight", theme="twilight realm",
        target={"floor": (130, 106, 126), "wall": (36, 38, 64)},
        pair_links={"portal": "pair"}, top_accent=0.25, floor_calm=0.45, floor_soft=0.8),
    # drifting-blocks. '_' and 'v' are the same starry void (closed); a block carries her along 'v'.
    "voidRift": dict(
        act=5, sheet="mat-void", theme="void rift",
        target={"floor": (134, 108, 172), "wall": (26, 21, 42)},
        hazards={"_": "chasm", "v": "chasm"}, void_style="tex", void_gain=0.85, cliff=1.0, links="v",
        top_accent=0.0, floor_calm=0.40, floor_soft=1.0),
    # mirror-rooms. A built castle: slate flags, purple brick with iron bands. Each mirror room
    # (zone `mirrorRoom`, `polishedFloor`) is floored with the sheet's polished black marble, cut to
    # the cell grid; '_' pits are the drop the module lets her fall into (closed in the mask: the
    # module opens them), 'p' 2x2 pillars are square piers with walk-behind tops; the boss cell of
    # the last floor carries a painted dais and throne (asset `throne`).
    "demonCastle": dict(
        act=5, sheet="mat-demon-castle", theme="demon castle",
        target={"floor": (80, 80, 104), "wall": (54, 34, 80)},
        hazards={"_": "chasm", "p": "pillar"}, void=(7, 4, 14), cliff=1.15, cliff_gain=1.75, chasm_amp=0.18,
        zone_surfaces={"mirrorRoom": dict(target=(50, 46, 84), calm=0.48, tile=2.0)},
        throne=True, carpet=(92, 22, 40), dais=(76, 68, 114),
        top_accent=0.0, floor_calm=0.36, floor_soft=0.8),
    # sluice-wheels (plans recovered from the review artifact; no module yet). Every channel is
    # painted as its dry stone bed and is open; a module draws the water and closes flooded ones.
    "oasisDepths": dict(
        act=3, sheet="mat-oasis-depths", theme="oasis depths",
        target={"floor": (190, 138, 76), "wall": (98, 60, 34)},
        open="wd", plate_zones=("channel",), plate_gain=0.78, plate_tint=(0.90, 1.0, 1.08),
        top_accent=0.0, floor_calm=0.50, floor_soft=0.8),
}


# BUILT dungeons (owner, 7 Dec: "Storm Nest corridors and paths should be right angles since it is a
# built structure, not an organic one. This needs to be applied to all non-organic structures";
# Desert Tomb: "it is a built structure so it should have right angles and have brick walls").
# render_plan.py paints these on the plan's cell grid: straight wall/floor and hazard edges with
# square corners, laid-brick wall faces, straight cut ledges over a drop; the walk mask is cut from
# that same straight field. Every other dungeon keeps the organic Act 1 cave boundary.
# A dungeon's own table entry may also say `built=True`; `render_plan.py --style` overrides both.
# `built_diag=True` (built mode only): a wall or hazard staircase of single-cell steps at least
# render_plan.DIAG_MIN long is drawn as ONE straight 45 degree edge (an octagonal tower ring);
# shorter notches stay square.
BUILT = frozenset({
    "stormNest", "desertTomb", "scorchedRuins", "volcanicForge", "demonBarracks",
    "stormreachSpire", "sunkenTempleDungeon", "twilightDungeon", "demonCastle",
})


def style_of(did):
    """'built' (right angles on the cell grid) or 'organic' (Act 1's warped cave edge)."""
    return "built" if (did in BUILT or DUNGEONS.get(did, {}).get("built")) else "organic"


def plan_path(fid):
    return os.path.join(PLANS, f"{fid}.json")


def load_plan(fid):
    p = json.load(open(plan_path(fid)))
    assert p["schema"] == "qok-floorplan-v1", fid
    assert p["cellPx"] == CELL, fid
    return p


def floors_of(did):
    p1 = load_plan(f"{did}-f1")
    return [f"{did}-f{n}" for n in range(1, p1["totalFloors"] + 1)]


SIDE = {"down": (0, 1), "up": (0, -1), "left": (-1, 0), "right": (1, 0),
        "south": (0, 1), "north": (0, -1), "west": (-1, 0), "east": (1, 0)}


def open_chars(did):
    """Plan characters this dungeon's walk mask (and the engine's '.' rows) opens: the schema's
    walkable set plus the dungeon table's `open` (ice she slides on, a crust she may cross)."""
    return WALKABLE | set(DUNGEONS.get(did, {}).get("open", ""))


def link_chars(did):
    """Plan characters that are CLOSED in the mask but that the dungeon's mechanic carries her
    across (a trestle the cart rides, a block lane, a mold that fills, a wall that breaks).
    export_runtime.py joins the ground on either side of such cells instead of failing."""
    return set(DUNGEONS.get(did, {}).get("links", ""))


MOUTH_THROUGH = 3      # rock cells between a mouth and the map edge that are still carved right through
MOUTH_ALCOVE = 2       # otherwise: how deep the mouth's bay goes into the rock


def mouth_cells(plan, m):
    """The cells a mouth owns: its own cell plus the walkable cells beside it across the corridor
    (so the whole corridor width leaves), and the art-only run beyond them. Near the map edge the
    run goes to the edge (the corridor leaves the picture into daylight). A mouth deep inside the
    map (the sealed second mouths of Shadow Cave, Magma Tunnels and Volcanic Forge sit in an end
    room, up to 50 cells from the edge) gets a short lit bay into the rock instead: a run to the
    edge would tunnel through whatever lies between."""
    rows, W, H = plan["rows"], plan["width"], plan["height"]
    WALKABLE = open_chars(plan["dungeonId"])
    dx, dy = SIDE.get(m.get("side", "down"), (0, 1))
    px, py = (1, 0) if dx == 0 else (0, 1)                    # across the corridor
    cells = [(m["x"], m["y"])]
    for s in (1, -1):
        x, y = m["x"] + s * px, m["y"] + s * py
        while 0 <= x < W and 0 <= y < H and rows[y][x] in WALKABLE and len(cells) < 7:
            cells.append((x, y)); x += s * px; y += s * py
    lines = []
    for (cx, cy) in cells:
        x, y = cx + dx, cy + dy; line = []
        while 0 <= x < W and 0 <= y < H:
            line.append((x, y)); x += dx; y += dy
        lines.append(line)
    n = len(lines[0]) if lines else 0
    first = max((next((i for i, (x, y) in enumerate(l) if rows[y][x] not in WALKABLE), len(l)) for l in lines), default=0)
    if n - first > MOUTH_THROUGH + int(plan.get("_pad", 0)):
        lines = [l[:first + MOUTH_ALCOVE] for l in lines]
    run = [c for l in lines for c in l]
    return cells, run, (dx, dy)
