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

NEW_NOTES = {(1, 2): "1  one turn", (2, 2): "2  one dead end", (2, 1): "3  two dead ends", (1, 1): "4  a loop",
             (0, 1): "5  loop + chest", (0, 0): "6  loop, 2 dead ends", (1, 0): "7  the Stag",
             (0, 2): "side: treasure", (2, 0): "side: treasure"}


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
        x0, y0 = z["rect"][0], z["rect"][1]
        txt = z["name"].replace(" (treasure)", "")
        note = notes.get(r, "")
        tx, ty = ox + x0 * C + 4, oy + (y0 + 14) * C - 34
        for i, line in enumerate([txt, note]):
            if not line: continue
            f = F(14, i == 0) if i == 0 else F(13)
            w = d.textlength(line, font=f)
            od.rectangle([tx - 2, ty + i * 17 - 1, tx + w + 3, ty + i * 17 + 16], fill=(0, 0, 0, 120))
            od.text((tx, ty + i * 17), line, fill=(255, 255, 255, 255) if i == 0 else (255, 220, 120, 255), font=f)
    im = Image.alpha_composite(im.convert("RGBA"), ov).convert("RGB"); d = ImageDraw.Draw(im)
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
to, Ro = stats(old); tn, Rn = stats(new)
old_notes = {r: f"{v['exits']} gaps, {v['deadEnds']} dead ends" for r, v in Ro.items()}
a = draw_map(old, "BEFORE (today's art)", f"every room is a full maze: {to['deadEnds']} dead ends, 9 room gaps, a 4-room loop; "
             f"route {to['routeSteps']} steps over 5 rooms", old_notes)
b = draw_map(new, "AFTER (new plan)", f"rooms get harder one at a time: {tn['deadEnds']} short dead ends, 8 room gaps, no room loop; "
             f"route {tn['routeSteps']} steps over 7 rooms", NEW_NOTES)
leg_h = 60
out = Image.new("RGB", (a.width + b.width + 20, max(a.height, b.height) + leg_h), (246, 242, 232))
out.paste(a, (0, 0)); out.paste(b, (a.width + 20, 0))
d = ImageDraw.Draw(out); y = max(a.height, b.height) + 8; x = 30
d.line([(x, y + 12), (x + 40, y + 12)], fill=ROUTE, width=5); d.text((x + 48, y + 3), "main route (south mouth to the Stag to the north mouth)", fill=(0, 0, 0), font=F(15)); x += 520
d.rectangle([x, y + 2, x + 30, y + 22], outline=(255, 214, 60), width=3); d.text((x + 38, y + 3), "gap to the next room (camera slides)", fill=(0, 0, 0), font=F(15)); x += 340
d.rectangle([x, y + 5, x + 14, y + 17], fill=(170, 100, 30)); d.text((x + 22, y + 3), "chest", fill=(0, 0, 0), font=F(15)); x += 90
d.polygon([(x + 7, y + 2), (x + 15, y + 12), (x + 7, y + 22), (x - 1, y + 12)], fill=(80, 200, 255)); d.text((x + 22, y + 3), "save crystal", fill=(0, 0, 0), font=F(15)); x += 140
d.rectangle([x, y + 2, x + 20, y + 22], fill=TREE); d.text((x + 28, y + 3), "trees (wall)", fill=(0, 0, 0), font=F(15)); x += 140
d.text((30, y + 30), "Paths are 3 cells wide everywhere. Numbers 1-7 on the right = order she meets the rooms on the main route.", fill=(60, 60, 60), font=F(14))
out.save(OUT)
print("saved", OUT, out.size)
