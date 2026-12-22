#!/usr/bin/env python3
"""Demon Castle 9F: lay the painted throne and carpet over the code-drawn ones.

    python3 scripts/acts/dungeons2/castle_throne_art.py --prep <codex-jobs/ship1/out>   # once: cut the two props out
    python3 scripts/acts/dungeons2/castle_throne_art.py [--floor <material.webp>]        # composite

render_plan.py draws a flat throne (paint_throne) and carpet into this floor. The floor's material
sheet (mat-demon-castle) is not in the cloud, so the floor is not re-rendered: the picture
render_plan.py made is the input (default: the one in git at FLOOR_REV) and only the throne's and the
carpet's own pixels change. Run this again after any new render of demonCastle-f9, with --floor.
Places come from render_plan.throne_layout(), so the walk mask stays right.
"""
import argparse, io, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(ROOT, "scripts", "auto", "battle"))
ART = os.path.join(HERE, "props")
REL = "public/acts-dungeons/demonCastle/demonCastle-f9-material.webp"
FLOOR_REV = "31277421"
PX = 48
CX, TOP = 50.5, 4.0                       # throne_layout: the boss's column, the wall's foot
CARPET = (49.0, 6.4, 52.0)                # x0, y0, x1 in cells; the south end is read off the picture
CHAIR_FOOT = 5.45                         # y of the chair's front edge, cells
THRONE_W = 2.75                           # width of the lower step, cells (the walk mask's hole is 2.5)


def prep(src):
    from install_monster_art import key_magenta, resize
    os.makedirs(ART, exist_ok=True)
    t = key_magenta(os.path.join(src, "castle-throne", "castle-throne-try1.png"))
    b = Image.fromarray(t.astype(np.uint8), "RGBA").getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    t = t[b[1]:b[3], b[0]:b[2]]
    w = int(THRONE_W * PX * 2)                                    # kept at twice the floor's scale
    Image.fromarray(resize(t, w, round(t.shape[0] * w / t.shape[1])).astype(np.uint8), "RGBA").save(os.path.join(ART, "castle-throne.webp"), "WEBP", lossless=True)
    # carpet: the weave repeats; find its period, then one whole number of periods, cross-faded into itself
    c = key_magenta(os.path.join(src, "castle-carpet", "castle-carpet-try1.png"))
    cols = np.where((c[..., 3] > 200).mean(0) > 0.97)[0]
    c = c[:, cols[0]:cols[-1] + 1, :3]
    g = c.mean(2); g = g - nd.gaussian_filter(g, 40)
    H = g.shape[0]; F = 90
    best = min(((np.abs(g[:F] - np.roll(g[y:y + F], 0, 0)).mean(), y) for y in range(H // 2, H - F)), key=lambda v: v[0])
    y = best[1]
    tile = c[:y].copy()
    low = lambda a: nd.gaussian_filter(a, (30, 30, 0))
    # the strip after the cut continues the pattern of the strip at the top: fade from the one into the other
    k = np.linspace(0, 1, F)[:, None, None]; k = k * k * (3 - 2 * k)
    tile[:F] = c[y:y + F] * (1 - k) + c[:F] * k
    # broad brightness drift from end to end would show as bands: flatten it along the length
    row = nd.gaussian_filter1d(tile.mean((1, 2)), 60, mode="wrap")
    tile *= (row.mean() / row)[:, None, None]
    w = int((CARPET[2] - CARPET[0]) * PX)
    rep = Image.fromarray(np.clip(np.concatenate([tile, tile, tile]), 0, 255).astype(np.uint8))
    h = round(y * w / tile.shape[1])
    rep = rep.resize((w, h * 3), Image.LANCZOS).crop((0, h, w, 2 * h))
    rep.save(os.path.join(ART, "castle-carpet.webp"), "WEBP", quality=95, method=6)
    print("throne", w, "carpet repeat", y, "of", H, "join error %.1f" % best[0], rep.size)


def compose(f):
    f = f.astype(np.float32); out = f.copy()
    # ── carpet: new cloth under the light the old one stood in ──
    x0, x1, y0 = int(CARPET[0] * PX), int(CARPET[2] * PX), int(round(CARPET[1] * PX))
    red = (f[:, x0 + 30:x1 - 30, 0] - f[:, x0 + 30:x1 - 30, 1:].max(2)).mean(1)
    ys = np.where(red[y0:] < 25)[0]
    y1 = y0 + int(ys[ys > 5 * PX][0])
    old = f[y0:y1, x0 + 26:x1 - 26]
    lum = old @ np.array([.4, .3, .3], np.float32)
    lum = nd.gaussian_filter(lum, (1.2, 7), mode="nearest")
    lum = np.pad(lum, ((0, 0), (26, 26)), mode="edge") / np.median(lum)
    tile = np.asarray(Image.open(os.path.join(ART, "castle-carpet.webp")).convert("RGB")).astype(np.float32)
    n = (y1 - y0) // tile.shape[0] + 2
    cloth = np.concatenate([tile] * n)[:y1 - y0]
    gain = 1.12
    lay = np.clip(cloth * gain * lum[..., None], 0, 255)
    # the two ends: a gold hem like the long edges, and a frayed last row
    hem = np.zeros(y1 - y0); hem[4:9] = 1; hem[-9:-4] = 1
    gold = cloth[:, 6:12].mean(1)[:, None, :] * gain * lum[..., None]
    lay = np.where(hem[:, None, None] > 0, gold, lay)
    lay[:3] *= .55; lay[-3:] *= .55
    out[y0:y1, x0:x1] = lay
    # ── the old throne goes: wall and dais beside it are copied over from two slabs further left ──
    tx0, tx1, ty0, ty1 = int((CX - 1.65) * PX), int((CX + 2.3) * PX), int(1.5 * PX), int((CHAIR_FOOT + .5) * PX)
    al = np.zeros(f.shape[:2], np.float32); al[ty0 + 4:ty1 - 4, tx0 + 4:tx1 - 4] = 1
    al = nd.gaussian_filter(al, 1.5)
    mid = int(CX * PX)
    src = out.copy()
    d = 144
    src[ty0:ty1, tx0:mid] = f[ty0:ty1, tx0 - d:mid - d]
    src[ty0:ty1, mid:tx1] = f[ty0:ty1, mid + d:tx1 + d]
    top = min(ty1, y0)
    m = al.copy(); m[top:, x0:x1] = 0
    out = out * (1 - m[..., None]) + src * m[..., None]
    # ── the painted throne, lit like the room, with a soft shadow right and down like the piers' ──
    t = Image.open(os.path.join(ART, "castle-throne.webp")).convert("RGBA")
    w = int(THRONE_W * PX); h = round(t.height * w / t.width)
    pm = np.asarray(t).astype(np.float32); pm[..., :3] *= pm[..., 3:] / 255
    sm = np.stack([np.asarray(Image.fromarray(pm[..., i], "F").resize((w, h), Image.LANCZOS)) for i in range(4)], 2)
    a = np.clip(sm[..., 3:] / 255, 0, 1); rgb = np.clip(sm[..., :3], 0, 255)
    X, Y = int(round(CX * PX - w / 2)), int(round(CHAIR_FOOT * PX)) + 6 - h
    full = np.zeros(f.shape[:2], np.float32); full[Y:Y + h, X:X + w] = a[..., 0]
    wall = int(TOP * PX)
    foot = full.copy(); foot[:wall] = 0
    sh = nd.gaussian_filter(np.roll(foot, (5, 9), (0, 1)), 5) * .62            # on the dais
    up = full.copy(); up[wall + 20:] = 0
    sh = np.maximum(sh, nd.gaussian_filter(np.roll(up, (6, 10), (0, 1)), 6) * .5)  # on the wall behind
    out *= (1 - sh)[..., None]
    reg = out[Y:Y + h, X:X + w]
    out[Y:Y + h, X:X + w] = reg * (1 - a) + rgb * 1.08
    out = np.clip(out + .5, 0, 255).astype(np.uint8)
    box = (min(tx0 - 8, X - 20), Y - 20, max(tx1 + 8, X + w + 40), y1 + 2)
    return out, box


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prep"); ap.add_argument("--floor"); ap.add_argument("--out", default=os.path.join(ROOT, REL)); ap.add_argument("--q", type=int, default=90)
    a = ap.parse_args()
    if a.prep:
        prep(a.prep)
    raw = open(a.floor, "rb").read() if a.floor else subprocess.check_output(["git", "show", f"{FLOOR_REV}:{REL}"], cwd=ROOT)
    f = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"))
    out, box = compose(f)
    same = out.copy(); same[box[1]:box[3], box[0]:box[2]] = f[box[1]:box[3], box[0]:box[2]]
    assert (same == f).all(), "pixels changed outside the throne and carpet"
    Image.fromarray(out).save(a.out, "WEBP", quality=a.q, method=6)
    back = np.asarray(Image.open(a.out).convert("RGB")).astype(np.float32)
    m = np.ones(f.shape[:2], bool); m[box[1]:box[3], box[0]:box[2]] = False
    print("changed box", box, "rest of the floor after saving: mean difference %.2f / 255" % np.abs(back - f)[m].mean(), os.path.getsize(a.out), "bytes (was", len(raw), ")")


if __name__ == "__main__":
    main()
