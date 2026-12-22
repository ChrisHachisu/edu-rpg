#!/usr/bin/env python3
"""Coastal Reef: where the tide may be DRAWN -> public/acts-dungeons/modules/a1-art/reef-f<N>-sea.png (half size, grey:
0 rock, 128 sand she can walk on, 255 painted pool). a1-tide.js draws the water through it, so no edge cuts across rock.
Looks only: the flood's own data is a1-tide-zones-d2.js (tide_bake.py). Run from anywhere: numpy + scipy + Pillow."""
import os, numpy as np
from PIL import Image
from scipy import ndimage as N
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', 'public', 'acts-dungeons'))
for f in (1, 2, 3):
    b = f'{ROOT}/coastalReef/coastalReef-f{f}'
    im = np.asarray(Image.open(b + '-material.webp').convert('RGB')).astype(np.float32)
    walk = np.asarray(Image.open(b + '-walk.png').convert('L')) > 127
    g = [N.gaussian_filter(im[..., k], 5) for k in range(3)]
    pool = (g[2] - g[0] > 9) & (g[1] - g[0] > 5) & ~walk          # the pools: the same floor, tinted deep blue
    pool = N.binary_opening(pool, iterations=8)
    lab, n = N.label(pool); size = N.sum(pool, lab, range(1, n + 1))
    pool = np.isin(lab, [i + 1 for i, s in enumerate(size) if s > 4000])
    pool = N.binary_fill_holes(N.binary_closing(np.pad(pool, 24), iterations=18))[24:-24, 24:-24]
    sea = N.binary_closing(np.pad(walk | pool, 24), iterations=14)[24:-24, 24:-24]   # the pale rim between a pool and its sand
    near = N.binary_dilation(pool, iterations=20)
    out = np.where(pool, 255, np.where(walk | (sea & near), 128, 0)).astype(np.uint8)
    Image.fromarray(out[::2, ::2]).quantize(4).save(f'{ROOT}/modules/a1-art/reef-f{f}-sea.png', optimize=True)
    print(f, im.shape, 'pools', int((size > 4000).sum()) if n else 0, 'pool px', int(pool.sum()))
