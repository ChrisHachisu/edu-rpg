#!/usr/bin/env python3
"""Snag census, step 0: every dungeon walk mask (Acts 2-5 and Act 1) as a raw file the node tools read.

  python3 scripts/auto/snags/masks.py [out dir]      (default: $SNAG_MASKS or <tmp>/qok-snag-masks)

One <floor>.bin per public/acts-dungeons/<id>/<floor>-walk.png and public/act1-dungeon-art/<floor>-walk.png (Act 1): u32 width, u32 height, then one byte a pixel
(1 = the mask's white, walkable, by the runtime's own test d[i*4] > 127 in dq-tiles.js a1mBuild).
"""
import glob, os, struct, sys, tempfile
from PIL import Image
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
out = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("SNAG_MASKS") or os.path.join(tempfile.gettempdir(), "qok-snag-masks")
os.makedirs(out, exist_ok=True)
n = 0
# A1FIX (22 Dec): the Act 1 dungeons now ship on the acts-dungeons floors (A1D2); a floor key there wins over the old
# act1-dungeon-art mask of the same name (that one is only the kill-switch game, qok-a1d2=0).
NEW = sorted(glob.glob(os.path.join(ROOT, "public", "acts-dungeons", "*", "*-walk.png")))
HAVE = {os.path.basename(p) for p in NEW}
for p in NEW + [q for q in sorted(glob.glob(os.path.join(ROOT, "public", "act1-dungeon-art", "*-walk.png"))) if os.path.basename(q) not in HAVE]:
    a = np.array(Image.open(p).convert("RGBA"))
    w = (a[:, :, 0] > 127).astype(np.uint8)
    h, wd = w.shape
    with open(os.path.join(out, os.path.basename(p).replace("-walk.png", "") + ".bin"), "wb") as f:
        f.write(struct.pack("<II", wd, h))
        f.write(w.tobytes())
    n += 1
print(n, "masks ->", out)
