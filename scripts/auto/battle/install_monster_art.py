#!/usr/bin/env python3
"""Install the three repainted battle sprites that used to be cut off at the bottom (Dec 2026).

    python3 scripts/auto/battle/install_monster_art.py --src <codex-jobs/ship1/out>     # writes the .webp files
    then: monster_bounds.py (paste MON_BOX) and restamp the baseline manifest (--restamp)

The paintings come on flat magenta. The magenta is keyed out from the outside in (and in closed
gaps between legs and coils), never inside the figure, so purple crystal stays purple; the edge
pixels are un-mixed so no pink line is left. The figure is then scaled and placed so that its head
and body lie over the old picture's, on a 1024 px wide canvas: `k` printed at the end is how much
taller the full figure is than the cut one, which MON_FULL in public/ui-overhaul.js uses to keep
the head the same size on screen.
"""
import argparse, hashlib, json, os, subprocess, io
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
HD = "assets/monsters-hd/monster-%s.webp"
BASE = "runtime/baselines/v1.17.1-ipad-hud-walk/"
MANIFEST = os.path.join(ROOT, "runtime/manifests/v1.17.1-ipad-hud-walk.json")
PICK = {"slime": 2, "darkKnight": 1, "crystalHydra": 1}
OLD_REV = "31277421"          # the last commit with the cut pictures


def key_magenta(path, band=3):
    """RGBA float cutout of a prop painted on flat magenta."""
    p = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    edge = np.concatenate([p[:4].reshape(-1, 3), p[-4:].reshape(-1, 3), p[:, :4].reshape(-1, 3), p[:, -4:].reshape(-1, 3)])
    m = np.median(edge[np.minimum(edge[:, 0], edge[:, 2]) - edge[:, 1] > 180], axis=0)
    near = np.sqrt(((p - m) ** 2).sum(2)) < 60
    lab, n = nd.label(near)
    size = np.bincount(lab.ravel())
    keep = size >= 24; keep[0] = False
    bg = keep[lab]
    zone = nd.binary_dilation(bg, np.ones((3, 3)), iterations=band) & ~bg
    span = min(m[0], m[2]) - m[1]
    t = np.where(zone, np.clip((np.minimum(p[..., 0], p[..., 2]) - p[..., 1]) / span, 0, 1), 0.0)
    a = 1 - t
    a[bg] = 0
    a[a < 0.04] = 0
    rgb = np.where(a[..., None] > 0, (p - t[..., None] * m) / np.maximum(a, 0.04)[..., None], 0)
    rgb = np.clip(rgb, 0, 255)
    # colour under faint edge pixels: carried out from the solid figure next to them, so scaling can not pull pink back
    solid = a >= 0.6
    iy, ix = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    rgb = np.where(solid[..., None], rgb, rgb[iy, ix])
    return np.dstack([rgb, a * 255])


def resize(rgba, w, h):
    """Premultiplied Lanczos."""
    a = rgba[..., 3:] / 255
    ch = [np.asarray(Image.fromarray(c.astype(np.float32), "F").resize((w, h), Image.LANCZOS)) for c in np.moveaxis(np.dstack([rgba[..., :3] * a, a[..., 0]]), 2, 0)]
    al = np.clip(ch[3], 0, 1)
    rgb = np.stack(ch[:3], 2) / np.maximum(al, 1e-3)[..., None]
    return np.dstack([np.clip(rgb, 0, 255), al * 255])


def register(old, new, q=8):
    """Scale and offset that lay the new figure's head over the old one's (coarse to fine search)."""
    ob = Image.fromarray(old.astype(np.uint8), "RGBA").getchannel("A").getbbox()
    top, bot = ob[1], ob[1] + int(0.62 * (ob[3] - ob[1]))
    def flat(x):
        a = x[..., 3:] / 255
        return x[..., :3] * a + 128 * (1 - a)
    best = None
    for q, ks, rad in ((8, np.arange(0.6, 1.25, 0.02), None), (4, None, 3), (2, None, 3)):
        o = flat(resize(old, old.shape[1] // q, old.shape[0] // q))[top // q:bot // q]
        if ks is None:
            ks = best[1] + np.arange(-4, 5) * 0.02 / (8 / q) / 2
        cand = None
        for k in ks:
            w, h = int(new.shape[1] * k / q), int(new.shape[0] * k / q)
            n = np.pad(flat(resize(new, w, h)), ((200, 200), (200, 200), (0, 0)), constant_values=128)
            if rad is None:
                nb = np.argwhere(np.abs(n - 128).sum(2) > 30).min(0)
                ys, xs = nb[0] - (0) + np.arange(-4, 5), None
                cx = np.argwhere(np.abs(n - 128).sum(2) > 30)[:, 1]
                ocx = np.argwhere(np.abs(o - 128).sum(2) > 30)[:, 1]
                x0 = int((cx.min() + cx.max()) / 2 - (ocx.min() + ocx.max()) / 2)
                xs = x0 + np.arange(-14, 15)
            else:
                ys = np.arange(-rad, rad + 1) * 2 + int(200 - (best[3] - top) / q); xs = np.arange(-rad, rad + 1) * 2 + int(200 - best[2] / q)
                ys = np.arange(ys[0], ys[-1] + 1); xs = np.arange(xs[0], xs[-1] + 1)
            for y in ys:
                for x in xs:
                    c = n[y:y + o.shape[0], x:x + o.shape[1]]
                    if y < 0 or x < 0 or c.shape != o.shape:
                        continue
                    e = np.abs(c - o).mean()
                    if cand is None or e < cand[0]:
                        cand = (e, k, (200 - x) * q, (200 - y) * q + top // q * q)
        best = cand
    # best[2], best[3]: where the new picture's corner sits on the old canvas
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    ap.add_argument("--restamp", action="store_true", help="copy the three files into the runtime baseline and restamp its manifest")
    a = ap.parse_args()
    if a.src:
        for n, t in PICK.items():
            old = np.asarray(Image.open(io.BytesIO(subprocess.check_output(["git", "show", f"{OLD_REV}:public/{HD % n}"], cwd=ROOT))).convert("RGBA")).astype(np.float32)
            new = key_magenta(os.path.join(a.src, f"monster-{n}", f"monster-{n}-try{t}.png"))
            err, k, dx, dy = register(old, new)
            fig = resize(new, int(new.shape[1] * k), int(new.shape[0] * k))
            im = Image.fromarray(np.clip(fig + 0.5, 0, 255).astype(np.uint8), "RGBA")
            b = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
            ob = Image.fromarray(old.astype(np.uint8), "RGBA").getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
            pad = 28
            w, h = b[2] - b[0], b[3] - b[1]
            x = min(max(int(dx) + b[0], pad), 1024 - pad - w)
            y = max(int(dy) + b[1], pad)
            cv = Image.new("RGBA", (1024, y + h + pad), (0, 0, 0, 0))
            cv.paste(im.crop((max(0, b[0] - 4), max(0, b[1] - 4), b[2] + 4, b[3] + 4)), (x - min(4, b[0]), y - min(4, b[1])))
            cv.save(os.path.join(ROOT, "public", HD % n), "WEBP", quality=90, method=6)
            print(n, "err %.1f scale %.3f" % (err, k), "old box", ob, "new", cv.size, (x, y, x + w, y + h), "k %.3f" % (h / (ob[3] - ob[1])),
                  "width k %.3f" % (w / (ob[2] - ob[0])), os.path.getsize(os.path.join(ROOT, "public", HD % n)))
    if a.restamp:
        doc = json.load(open(MANIFEST)); by = {e["path"]: e for e in doc["files"]}
        for n in PICK:
            d = open(os.path.join(ROOT, "public", HD % n), "rb").read()
            open(os.path.join(ROOT, BASE, HD % n), "wb").write(d)
            by[HD % n].update(bytes=len(d), sha256=hashlib.sha256(d).hexdigest())
        doc["totalBytes"] = sum(e["bytes"] for e in doc["files"])
        print("EXPECTED_TOTAL_BYTES in scripts/runtime_baseline.py must read", doc["totalBytes"])
        json.dump(doc, open(MANIFEST, "w"), indent=2); open(MANIFEST, "a").write("\n")


if __name__ == "__main__":
    main()
