#!/usr/bin/env python3
"""Take the ruled edges off the light pools baked into the cave floors, without the material sheets.

    D2_PLANS=<plans> python3 scripts/acts/dungeons2/soften_light_pools.py --rev <git rev of the floors> [--check] <floor> ...

render_plan.paint() rounds its light field to five levels, so a wide cave floor shows curved lines where
one level meets the next. The field comes from the plan's shape alone, so it can be worked out again here:
paint() is run up to that point with blank materials, and the finished floor picture is divided by the
rounded light and multiplied by the smooth one, on open floor only. The walls keep their steps.
The floors are always read from git at --rev, so running it twice changes nothing twice.
--check only prints how strong the step is before and after (levels of 255 across the contour).
"""
import argparse, io, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import d2common as C

ROOT = C.ROOT
MARK = "    light = q + (light - q) * 0.25\n"


class Got(Exception):
    pass


def field(fid):
    src = open(os.path.join(HERE, "render_plan.py"), encoding="utf8").read()
    assert src.count(MARK) == 1
    src = src.replace(MARK, "    raise Got(light, q, a, lamp)\n")
    ns = {"__name__": "render_plan_probe", "__file__": os.path.join(HERE, "render_plan.py"), "Got": Got}
    exec(compile(src, "render_plan.py", "exec"), ns)
    did = fid.rsplit("-f", 1)[0]
    plan = C.load_plan(fid); pad = ns["needs_pad"](plan)
    blank = {k: np.full((531, 531, 3), 128, np.uint8) for k in ("floor", "wall", "rubble", "accent")}
    ns["sheet_tiles"] = lambda d: None
    ns["slab_floor"] = lambda tiles, w, h, *r, **k: np.full((h, w, 3), 128, np.float32)
    try:
        ns["paint"](ns["pad_plan"](plan, pad) if pad else plan, blank, C.DUNGEONS[did], built=C.style_of(did) == "built")
    except Got as g:
        light, q, a, _ = g.args
    else:
        raise SystemExit("paint() never reached its light")
    if pad:
        n = round(pad * light.shape[0] / (plan["height"] + 2 * pad))
        light, q, a = (v[n:v.shape[0] - n, n:v.shape[1] - n] for v in (light, q, a))
    size = (plan["width"] * C.CELL, plan["height"] * C.CELL)               # paint() works larger than the picture it saves
    return [np.asarray(Image.fromarray(np.ascontiguousarray(v).astype(np.float32), "F").resize(size, Image.BOX)) for v in (light, q, a)]


def step(img, q, a):
    """Median brightness jump across the contours on open floor, less the jump the floor's own texture makes."""
    lum = nd.gaussian_filter(img.astype(np.float32).mean(2), 1.0)
    d = 6; ok = nd.minimum_filter(a, 2 * d + 5) > 0.97
    dy = q[2 * d:] - q[:-2 * d]; dl = lum[2 * d:] - lum[:-2 * d]; m = (np.abs(dy) > 0.1) & ok[d:-d]
    return (float(np.mean(dl[m] * np.sign(dy[m]))), int(m.sum())) if m.sum() > 50 else (0.0, 0)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("floors", nargs="+"); ap.add_argument("--rev", required=True)
    ap.add_argument("--check", action="store_true"); ap.add_argument("--q", type=int, default=88); ap.add_argument("--out", default=C.PUBLIC)
    a_ = ap.parse_args()
    for fid in a_.floors:
        did = fid.rsplit("-f", 1)[0]; rel = f"public/acts-dungeons/{did}/{fid}-material.webp"
        raw = subprocess.check_output(["git", "show", f"{a_.rev}:{rel}"], cwd=ROOT)
        im = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB")).astype(np.float32)
        light, q, a = field(fid)
        assert light.shape == im.shape[:2], (fid, light.shape, im.shape)
        old = q + (light - q) * 0.25
        w = np.clip((a - 0.5) * 2, 0, 1)
        best = None
        for p in (0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5):                       # the render's later contrast stretch makes the step a little stronger than the light's
            k = np.clip(np.maximum(light - 0.075, 0.05) / np.maximum(old, 0.05), 0.8, 1.25) ** p
            new = np.clip(im * (1 + (k - 1) * w)[..., None], 0, 255)
            s = step(new, q, a)
            if best is None or abs(s[0]) < abs(best[1][0]):
                best = (p, s, new)
        b = step(im, q, a)
        msg = f"{fid}: step {b[0]:.1f} -> {best[1][0]:.1f} levels over {b[1]} px (power {best[0]})"
        if not a_.check and b[1]:
            dst = os.path.join(a_.out, did, f"{fid}-material.webp") if a_.out == C.PUBLIC else os.path.join(a_.out, f"{fid}-material.webp")
            Image.fromarray((best[2] + 0.5).clip(0, 255).astype(np.uint8)).save(dst, "WEBP", quality=a_.q, method=6)
            msg += f", {len(raw) / 1e6:.2f} -> {os.path.getsize(dst) / 1e6:.2f} MB"
        print(msg, flush=True)


if __name__ == "__main__":
    main()
