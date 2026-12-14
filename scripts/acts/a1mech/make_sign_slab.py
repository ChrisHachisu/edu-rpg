#!/usr/bin/env python3
"""Build public/act1-dungeon-art/assets/asset-signSlab.png: the free-standing dungeon sign.

Owner pick, 14 Dec 2026 (mock-up C): a plain grey standing slab on every floor that carries a
'sign' asset on the acts-dungeons (material) layer. The slab is the Desert Tomb stele
(acts-dungeons/modules/r2-art/tomb-stele.png) cropped to its pixels, turned grey with a slight
cool tint, and scaled to 62 px tall on the 48 px cell grid: the exact picture of the mock-up.
dq-tiles.js draws it at 1.0 (A2D_ASC.signSlab), bottom-centre on the sign's cell.

Run from the repo root:  python3 scripts/acts/a1mech/make_sign_slab.py [--check]
"""
import io, os, sys
from PIL import Image, ImageEnhance, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
SRC = os.path.join(ROOT, "public/acts-dungeons/modules/r2-art/tomb-stele.png")
OUT = os.path.join(ROOT, "public/act1-dungeon-art/assets/asset-signSlab.png")
HEIGHT = 62


def build():
    im = Image.open(SRC).convert("RGBA")
    im = im.crop(im.getbbox())
    alpha = im.getchannel("A")
    grey = ImageEnhance.Brightness(ImageOps.grayscale(im.convert("RGB"))).enhance(0.78)
    rgb = Image.merge("RGB", (grey.point(lambda v: int(v * 0.93)), grey.point(lambda v: int(v * 0.96)), grey))
    im = rgb.convert("RGBA")
    im.putalpha(alpha)
    im = im.resize((round(im.width * HEIGHT / im.height), HEIGHT), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def main():
    data = build()
    if "--check" in sys.argv[1:]:
        ok = os.path.exists(OUT) and open(OUT, "rb").read() == data
        print("asset-signSlab.png", "matches" if ok else "DIFFERS from the build")
        return 0 if ok else 1
    with open(OUT, "wb") as f:
        f.write(data)
    print("wrote", os.path.relpath(OUT, ROOT), len(data), "B")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
