#!/usr/bin/env python3
"""Preview of the pending Demon Barracks plans: the floor (built cells), the guards' beats (lines, start dot, arrow),
their vision cones at a few moments of the beat (the polygons the solver used, from <plan>.cones.json), the proven
young-tier route (red), alcoves, chests, crystal, stairs.
    python3 preview_barracks.py <plan dir> <png dir> [old plan dir]"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

PD, OUT = sys.argv[1], sys.argv[2]
OLD = sys.argv[3] if len(sys.argv) > 3 else None
C = 16
FD = "/usr/share/fonts/truetype/dejavu/"
F = lambda s, b=False: ImageFont.truetype(FD + ("DejaVuSans-Bold.ttf" if b else "DejaVuSans.ttf"), s)
WALL, WALL2, FLOOR, ROUTE = (52, 30, 28), (44, 25, 24), (176, 160, 146), (214, 30, 40)
GCOL = [(40, 90, 220), (0, 150, 120), (170, 60, 200), (230, 120, 0)]
ICON = {"chest": ((190, 140, 30), "C"), "save": ((80, 200, 230), "S"), "stairsNext": ((250, 250, 250), "v"), "stairsPrev": ((250, 250, 250), "^"),
        "mouth": ((250, 250, 250), "M"), "boss": ((200, 0, 0), "B")}


def draw(p, cones, title, sub):
    W, H = p["width"], p["height"]; m = 24; top = 84
    im = Image.new("RGB", (W * C + 2 * m, H * C + top + m + 40), (246, 242, 232)); d = ImageDraw.Draw(im, "RGBA")
    d.text((m, 10), title, fill=(20, 20, 20), font=F(22, True)); d.text((m, 42), sub, fill=(70, 70, 70), font=F(13))
    ox, oy = m, top
    for y in range(H):
        for x in range(W):
            ch = p["rows"][y][x]
            col = FLOOR if ch == "." else ((120, 110, 100) if ch == "p" else (WALL if (x + y) % 2 else WALL2))
            d.rectangle([ox + x * C, oy + y * C, ox + x * C + C - 1, oy + y * C + C - 1], fill=col)
    for z in p.get("zones", []):
        if z["kind"] == "alcove":
            for c in z["cells"]: d.rectangle([ox + c[0] * C + 2, oy + c[1] * C + 2, ox + c[0] * C + C - 3, oy + c[1] * C + C - 3], outline=(60, 160, 60), width=2)
    for gi, cs in enumerate(cones or []):
        for poly in cs["polys"]:
            col = GCOL[cs["guard"] % len(GCOL)]
            d.polygon([(ox + x / 48 * C, oy + y / 48 * C) for x, y in poly], fill=col + (38,), outline=col + (150,))
    guards = [a for a in p["assets"] if a["kind"] == "guard"]
    for g in guards:
        col = GCOL[g["id"] % len(GCOL)]; w = g["waypoints"] + ([g["waypoints"][0]] if g["mode"] == "loop" else [])
        d.line([(ox + (x + .5) * C, oy + (y + .5) * C) for x, y in w], fill=col + (255,), width=4)
        x, y = g["x"], g["y"]; d.ellipse([ox + x * C + 2, oy + y * C + 2, ox + x * C + C - 2, oy + y * C + C - 2], fill=col + (255,), outline=(255, 255, 255))
        fx, fy = g["facing"]; d.line([(ox + (x + .5) * C, oy + (y + .5) * C), (ox + (x + .5 + fx * 1.4) * C, oy + (y + .5 + fy * 1.4) * C)], fill=(255, 255, 255), width=3)
        d.text((ox + x * C + C + 2, oy + y * C - 4), f"G{g['id']} {g['mode']}", fill=col, font=F(11, True))
    r = p.get("route") or []
    if r: d.line([(ox + (x + .5) * C, oy + (y + .5) * C) for x, y in r], fill=ROUTE + (230,), width=3)
    for a in p["assets"]:
        if a["kind"] in ICON:
            col, t = ICON[a["kind"]]; x, y = a["x"], a["y"]
            d.rectangle([ox + x * C, oy + y * C, ox + x * C + C - 1, oy + y * C + C - 1], fill=col, outline=(0, 0, 0))
            d.text((ox + x * C + 3, oy + y * C + 1), t, fill=(0, 0, 0), font=F(11, True))
    t = p.get("tests") or {}
    sv = (t.get("solver") or {})
    line = "  ".join(f"{k}: {'PASS' if v.get('ok') else 'FAIL'} ({v.get('sec', '-')} s, waits {v.get('waitSec', '-')} s)" for k, v in (sv.get("tiers") or {}).items())
    if not line and t.get("summary"): line = "live plan: " + t["summary"][:150]
    d.text((m, oy + H * C + 8), line or "not solved yet", fill=(20, 90, 20) if t.get("pass") else (160, 20, 20), font=F(13, True))
    d.text((m, oy + H * C + 26), f"guard corridors 2 cells wide: {t.get('guardLanesMaxWidth', '?')} max; alcoves: {t.get('alcoves', '?')}; period {p['mechanic']['params']['periodTicks']} ticks", fill=(60, 60, 60), font=F(12))
    return im


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for n in range(1, 7):
        f = os.path.join(PD, f"demonBarracks-f{n}.json")
        if not os.path.exists(f): continue
        p = json.load(open(f)); cf = f.replace(".json", ".cones.json")
        cones = json.load(open(cf)) if os.path.exists(cf) else None
        im = draw(p, cones, f"Demon Barracks {n}F (NEW, pending): {p['title']}", p["description"][:150])
        if OLD and os.path.exists(os.path.join(OLD, f"demonBarracks-f{n}.json")):
            o = json.load(open(os.path.join(OLD, f"demonBarracks-f{n}.json")))
            im2 = draw(o, None, f"{n}F today (live)", "halls 15 x 9, corridors 3 wide")
            both = Image.new("RGB", (im.width + im2.width + 20, max(im.height, im2.height)), (255, 255, 255))
            both.paste(im2, (0, 0)); both.paste(im, (im2.width + 20, 0)); im = both
        out = os.path.join(OUT, f"demonBarracks-f{n}-plan.png"); im.save(out); print(out, im.size)
