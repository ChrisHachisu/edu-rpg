#!/usr/bin/env python3
"""Old vs new Haunted Forest plan, side by side, main route drawn.  preview.py old.json new.json out.png"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import checks

OLD, NEW, OUT = sys.argv[1:4]
C = 15                                   # px per cell
FD = "/usr/share/fonts/truetype/dejavu/"
F = lambda s, b=False: ImageFont.truetype(FD + ("DejaVuSans-Bold.ttf" if b else "DejaVuSans.ttf"), s)
TREE, TREE2, GROUND, ROUTE = (34, 52, 36), (24, 38, 26), (196, 170, 124), (214, 40, 40)

def gen_notes(p):
    """room notes from the generator's own record (mazeGen), else from the checks' room table."""
    g = (p.get("mazeGen") or {}).get("rooms")
    if not g: return None
    sz = lambda v: f"{v['nodes']} nodes\n" if v.get("nodes") else ""
    return {tuple(int(v) for v in k.split(",")): (f"{v['order']}: {sz(v)}{v['deadEnds']} dead ends\ncx {v['complexity']}" if v["order"]
            else f"side: {sz(v)}{v['deadEnds']} dead ends\ntreasure") for k, v in g.items()}


def draw_map(p, title, sub, notes):
    W, H = p["width"], p["height"]; m = 30; top = 92
    im = Image.new("RGB", (W * C + 2 * m, H * C + top + m), (246, 242, 232)); d = ImageDraw.Draw(im)
    d.text((m, 14), title, fill=(20, 20, 20), font=F(26, True)); d.text((m, 50), sub, fill=(70, 70, 70), font=F(16))
    ox, oy = m, top
    for y in range(H):
        for x in range(W):
            col = GROUND if p["rows"][y][x] == "." else (TREE if (x + y) % 2 else TREE2)
            d.rectangle([ox + x * C, oy + y * C, ox + x * C + C - 1, oy + y * C + C - 1], fill=col)
    # room frames
    for z in p["zones"]:
        x0, y0, x1, y1 = z["rect"]
        d.rectangle([ox + x0 * C, oy + y0 * C, ox + (x1 + 1) * C - 1, oy + (y1 + 1) * C - 1], outline=(250, 250, 250), width=1)
    # gaps between rooms
    for e in p["mechanic"]["exits"]:
        gx, gy, gw, gh = e["gap"]
        d.rectangle([ox + gx * C, oy + gy * C, ox + (gx + gw) * C - 1, oy + (gy + gh) * C - 1], outline=(255, 214, 60), width=3)
    # main route
    pts = [(ox + (c[0] + .5) * C, oy + (c[1] + .5) * C) for c in p["route"]]
    d.line(pts, fill=ROUTE, width=5, joint="curve")
    # room names / notes, on a see-through band so the paths under them still show
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    for z in p["zones"]:
        r = tuple(int(v) for v in z["id"].split(","))
        x0, y0, x1, y1 = z["rect"]
        txt = z["name"].replace(" (treasure)", "")
        note = notes.get(r, "")
        tx, ty = ox + x0 * C + 4, oy + y0 * C + 4
        for i, line in enumerate([txt] + note.split("\n")):
            if not line: continue
            f = F(14, i == 0) if i == 0 else F(13)
            w = d.textlength(line, font=f)
            od.rectangle([tx - 2, ty + i * 17 - 1, tx + w + 3, ty + i * 17 + 16], fill=(0, 0, 0, 120))
            od.text((tx, ty + i * 17), line, fill=(255, 255, 255, 255) if i == 0 else (255, 220, 120, 255), font=f)
    im = Image.alpha_composite(im.convert("RGBA"), ov).convert("RGB"); d = ImageDraw.Draw(im)
    # one phone screen (390 x 782 px = 8.1 x 16.3 cells) over the first room on the way
    lad = checks.maze(p)[1]
    if lad:
        G = checks.geom(p); x0, y0, x1, y1 = G["rooms"][lad[0]["room"]]["rect"]; vw, vh = checks.VIEW
        cx, cy = (x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2
        bx0, by0, bx1, by1 = ox + (cx - vw / 2) * C, oy + (cy - vh / 2) * C, ox + (cx + vw / 2) * C, oy + (cy + vh / 2) * C
        for k in range(0, int(bx1 - bx0), 12): d.line([(bx0 + k, by0), (min(bx1, bx0 + k + 6), by0)], fill=(60, 160, 255), width=3); d.line([(bx0 + k, by1), (min(bx1, bx0 + k + 6), by1)], fill=(60, 160, 255), width=3)
        for k in range(0, int(by1 - by0), 12): d.line([(bx0, by0 + k), (bx0, min(by1, by0 + k + 6))], fill=(60, 160, 255), width=3); d.line([(bx1, by0 + k), (bx1, min(by1, by0 + k + 6))], fill=(60, 160, 255), width=3)
    # things
    for a in p["assets"]:
        cx, cy = ox + (a["x"] + .5) * C, oy + (a["y"] + .5) * C
        if a["kind"] == "chest":
            d.rectangle([cx - 7, cy - 6, cx + 7, cy + 6], fill=(170, 100, 30), outline=(60, 30, 0), width=2)
        elif a["kind"] == "boss":
            d.ellipse([cx - 11, cy - 11, cx + 11, cy + 11], fill=(120, 40, 170), outline=(255, 255, 255), width=2)
            d.text((cx + 14, cy - 10), "Stag", fill=(255, 255, 255), font=F(14, True))
        elif a["kind"] == "save":
            d.polygon([(cx, cy - 10), (cx + 8, cy), (cx, cy + 10), (cx - 8, cy)], fill=(80, 200, 255), outline=(0, 60, 120))
        elif a["kind"] == "mouth":
            lab = "IN (south mouth)" if a["side"] == "south" else "OUT (north mouth)"
            d.rectangle([cx - 22, cy - 7, cx + 22, cy + 7], fill=(255, 240, 120), outline=(0, 0, 0))
            tw = d.textlength(lab, font=F(13, True))
            ty = oy + H * C + 6 if a["side"] == "south" else oy - 20
            d.text((cx - tw / 2, ty), lab, fill=(0, 0, 0), font=F(13, True))
    return im


def stats(p):
    t = checks.tests(p); R = checks.per_room(p)
    return t, R


old, new = json.load(open(OLD)), json.load(open(NEW))
TITLES = (sys.argv[4] if len(sys.argv) > 4 else "BEFORE", sys.argv[5] if len(sys.argv) > 5 else "AFTER")
def sub(p, t):
    mz, lad = checks.maze(p); bad = [k for k, (ok, _) in mz.items() if not ok]
    return (f"{t['deadEnds']} dead ends, {len(p['mechanic']['exits'])} room gaps, route {t['routeSteps']} steps over {len(lad)} rooms; "
            + ("maze checks: all pass" if not bad else f"maze checks: {len(bad)} of {len(mz)} FAIL"))
to, Ro = stats(old); tn, Rn = stats(new)
default = lambda R: {r: f"{v['nodes']} nodes, {v['deadEnds']} dead ends" for r, v in R.items()}
a = draw_map(old, TITLES[0], sub(old, to), gen_notes(old) or default(Ro))
b = draw_map(new, TITLES[1], sub(new, tn), gen_notes(new) or default(Rn))
leg_h = 60
out = Image.new("RGB", (a.width + b.width + 20, max(a.height, b.height) + leg_h), (246, 242, 232))
out.paste(a, (0, 0)); out.paste(b, (a.width + 20, 0))
d = ImageDraw.Draw(out); y = max(a.height, b.height) + 8; x = 30
d.line([(x, y + 12), (x + 40, y + 12)], fill=ROUTE, width=5); d.text((x + 48, y + 3), "main route (south mouth to the Stag to the north mouth)", fill=(0, 0, 0), font=F(15)); x += 520
d.rectangle([x, y + 2, x + 30, y + 22], outline=(255, 214, 60), width=3); d.text((x + 38, y + 3), "gap to the next room (camera slides)", fill=(0, 0, 0), font=F(15)); x += 340
d.rectangle([x, y + 5, x + 14, y + 17], fill=(170, 100, 30)); d.text((x + 22, y + 3), "chest", fill=(0, 0, 0), font=F(15)); x += 90
d.polygon([(x + 7, y + 2), (x + 15, y + 12), (x + 7, y + 22), (x - 1, y + 12)], fill=(80, 200, 255)); d.text((x + 22, y + 3), "save crystal", fill=(0, 0, 0), font=F(15)); x += 140
d.rectangle([x, y + 2, x + 20, y + 22], fill=TREE); d.text((x + 28, y + 3), "trees (wall)", fill=(0, 0, 0), font=F(15)); x += 140
d.rectangle([x, y + 2, x + 30, y + 22], outline=(60, 160, 255), width=3); d.text((x + 38, y + 3), "one phone screen", fill=(0, 0, 0), font=F(15))
Go, Gn = checks.geom(old), checks.geom(new)
d.text((30, y + 30), f"Left: paths {Go['path']} cells, tree walls {Go['wall']} cells. Right: paths {Gn['path']} cells, tree walls {Gn['wall']} cell (2 at the map's rim). "
       "Numbers 1-7 = order she meets the rooms on the main route; cx (complexity) = dead ends + wrong-way nodes + junctions on her way.", fill=(60, 60, 60), font=F(14))
out.save(OUT)
print("saved", OUT, out.size)
