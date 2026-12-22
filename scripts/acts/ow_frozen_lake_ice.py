#!/usr/bin/env python3
"""Act 2 overworld: the Frozen Lake round its cave (cells 254-279 x 347-369) is ice, not pale waves (art audit, 22 Dec 2026).
The lake's own shoreline is kept: only its water pixels change, to the ice the dungeon's first floor is painted with
(acts-dungeons/frozenLake/frozenLake-f1-material.webp), toned to the overworld, with frost along the shore. Collision is
untouched. Run once on the pale-water chunks (it stops if the lake is ice already); --write saves chunks, underpaint and manifest."""
import hashlib, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as N
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); A = os.path.join(ROOT, 'public/act2-hifi/')
OX, OY, P = 161, 222, 32; X0, Y0, X1, Y1 = 250, 343, 283, 373
raw = open(A + 'manifest.json').read(); m = json.loads(raw); parts = []
im = np.zeros(((Y1 - Y0) * P, (X1 - X0) * P, 3), np.uint8)
for c in m['chunks']:
    a, b = [int(v[1:]) for v in c['id'].split('-')]; cx, cy = (OX + a * 16 - X0) * P, (OY + b * 16 - Y0) * P
    if cx < im.shape[1] and cx + 512 > 0 and cy < im.shape[0] and cy + 512 > 0:
        parts.append((c, cx, cy)); g = np.asarray(Image.open(A + c['ground']).convert('RGB'))
        x0, y0, x1, y1 = max(0, cx), max(0, cy), min(im.shape[1], cx + g.shape[1]), min(im.shape[0], cy + g.shape[0]); im[y0:y1, x0:x1] = g[y0 - cy:y1 - cy, x0 - cx:x1 - cx]
f = im.astype(np.float32); blue = f[..., 2] - f[..., 0]
lab, n = N.label(N.binary_opening(N.gaussian_filter(blue, 1.5) > 62, iterations=3)); k = np.bincount(lab.ravel()); k[0] = 0
if not n or k.max() < 100000: sys.exit('no pale lake here: already ice?')
lake = N.binary_fill_holes(np.pad(lab == k.argmax(), 1))[1:-1, 1:-1]; lake &= N.gaussian_filter(blue, 1.5) > 50; lake = N.binary_closing(lake, iterations=3)
if np.median(f[lake][:, 0]) > 105: sys.exit('the lake is ice already')
# the dungeon's ice, whole, with its ice blocks painted over by ice from beside them
src = Image.open(os.path.join(ROOT, 'public/acts-dungeons/frozenLake/frozenLake-f1-material.webp')).convert('RGB').crop((440, 175, 1470, 640)); t = np.asarray(src).astype(np.float32)
def patch(x, y, r, sx, sy):                                     # soft round copy: centre, radius, donor offset (px of the crop)
    yy, xx = np.mgrid[0:t.shape[0], 0:t.shape[1]]; w = np.clip((r - np.hypot(xx - x, yy - y)) / 14, 0, 1)[..., None]
    t[:] = t * (1 - w) + np.roll(t, (-sy, -sx), (0, 1)) * w
patch(68, 178, 52, 150, 60); patch(638, 130, 52, 150, 90); patch(930, 270, 56, -170, 40); patch(688, 0, 50, -150, 70); patch(352, 0, 50, 120, 90)
s = 0.8; t = np.asarray(Image.fromarray(t.clip(0, 255).astype(np.uint8)).resize((int(t.shape[1] * s), int(t.shape[0] * s)), Image.LANCZOS)).astype(np.float32)
t = np.concatenate([t, t[::-1]], 0)                              # mirrored downwards: the lake is taller than the dungeon's room
t = np.concatenate([t, t[:, ::-1]], 1)
ys, xs = np.nonzero(lake); ice = np.zeros_like(f); h, w = ys.max() + 1 - ys.min(), xs.max() + 1 - xs.min(); ice[ys.min():ys.min() + h, xs.min():xs.min() + w] = t[:h, :w]
g = ice.mean(-1, keepdims=True); ice = g + (ice - g) * 0.72; ice = 150 + (ice - ice[lake].mean(0)) * 0.8 + np.array([-8, 32, 62])   # paler and calmer than underground
d = N.distance_transform_edt(lake); wob = N.gaussian_filter(np.random.default_rng(7).standard_normal(d.shape), 5) * 60
fr = np.clip(1 - (d + wob) / 26, 0, 1)[..., None] ** 1.4 * 0.75; ice = ice * (1 - fr) + np.array([226, 236, 247]) * fr       # frost along the shore
al = np.clip(N.gaussian_filter(lake.astype(np.float32), 0.8), 0, 1)[..., None]; out = (f * (1 - al) + ice * al).clip(0, 255).astype(np.uint8)
if '--write' not in sys.argv: Image.fromarray(out).save(sys.argv[1] if len(sys.argv) > 1 else 'lake-ice.png'); sys.exit()
hit = al[..., 0] > 0.004
for c, cx, cy in parts:
    p = A + c['ground']; g = np.asarray(Image.open(p).convert('RGB')).copy(); H, W = g.shape[:2]
    x0, y0, x1, y1 = max(0, cx), max(0, cy), min(im.shape[1], cx + W), min(im.shape[0], cy + H)
    if not hit[y0:y1, x0:x1].any(): continue
    g[y0 - cy:y1 - cy, x0 - cx:x1 - cx] = out[y0:y1, x0:x1]; Image.fromarray(g).save(p, 'WEBP', lossless=True, method=6)
    c['groundSha256'] = hashlib.sha256(open(p, 'rb').read()).hexdigest(); print(c['id'], g.shape, os.path.getsize(p))
u = Image.open(A + 'underpaint.webp').convert('RGB'); q = m['underpaint']['pixelsPerCell']            # the small picture shown while the chunks load
box = ((X0 - OX) * q, (Y0 - OY) * q); small = lambda i: i.resize(((X1 - X0) * q, (Y1 - Y0) * q), Image.BOX)
u.paste(small(Image.fromarray(out)), box, small(Image.fromarray((hit * 255).astype(np.uint8)))); u.save(A + 'underpaint.webp', 'WEBP', quality=90, method=6)
open(A + 'manifest.json', 'w').write(json.dumps(m, separators=(',', ':'), ensure_ascii=False) + ('\n' if raw.endswith('\n') else ''))
