#!/usr/bin/env python3
"""Join the four repainted quarters of an isle into one master with blended joins (see DETAIL.md).

    python3 design/codex-jobs/isles/tools/join_details.py frostfallPeaks picked/isle-frostfallPeaks.png \
        q0.png q1.png q2.png q3.png -o picked/isle-frostfallPeaks-detail.png

Each quarter (22 cells) is brought to 57 px per cell (1254 px), its colour drift against the accepted master removed
(low frequencies are taken from the master, so the four agree across the joins and nothing moves in tone), and the
quarters are cross-faded over the 4-cell overlap with a smooth ramp. Output: 2280 px for 40 cells; install_isles.py
then scales it DOWN to 1920. Prints how far the two quarters disagree in the middle of each join (identical quarters: 0; over about 12: look).
"""
import argparse, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
CELLS, Q, STEP, PPC = 40, 22, 18, 57
if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('isle'); ap.add_argument('master'); ap.add_argument('q', nargs=4); ap.add_argument('-o', required=True); a = ap.parse_args()
    W = CELLS * PPC; S = Q * PPC
    master = np.asarray(Image.open(a.master).convert('RGB').resize((W, W), Image.LANCZOS)).astype(np.float32)
    acc = np.zeros((W, W, 3), np.float32); wsum = np.zeros((W, W, 1), np.float32)
    ramp = np.ones(S, np.float32); ov = (Q - STEP) * PPC; t = (np.arange(ov) + 0.5) / ov; sm = t * t * (3 - 2 * t)
    lows = lambda x: np.stack([ndi.gaussian_filter(x[..., i], PPC * 0.75) for i in range(3)], -1)
    parts = []
    for n, f in enumerate(a.q):
        x0, y0 = (n % 2) * STEP * PPC, (n // 2) * STEP * PPC
        q = np.asarray(Image.open(f).convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32)
        q = np.clip(q + lows(master[y0:y0 + S, x0:x0 + S]) - lows(q), 0, 255)          # tone from the master, detail from the quarter
        wx = ramp.copy(); wy = ramp.copy()
        if n % 2 == 0: wx[-ov:] = 1 - sm
        else: wx[:ov] = sm
        if n // 2 == 0: wy[-ov:] = 1 - sm
        else: wy[:ov] = sm
        w = (wy[:, None] * wx[None, :])[..., None]
        acc[y0:y0 + S, x0:x0 + S] += q * w; wsum[y0:y0 + S, x0:x0 + S] += w; parts.append((x0, y0, q))
    out = acc / np.maximum(wsum, 1e-6)
    Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8)).save(a.o)
    mid = STEP * PPC + ov // 2                                                         # the middle of each join: how far the two quarters disagree there
    dv = float(np.abs(parts[0][2][:, mid - parts[0][0]] - parts[1][2][:, mid - parts[1][0]]).mean()), float(np.abs(parts[2][2][:, mid - parts[2][0]] - parts[3][2][:, mid - parts[3][0]]).mean())
    dh = float(np.abs(parts[0][2][mid - parts[0][1]] - parts[2][2][mid - parts[2][1]]).mean()), float(np.abs(parts[1][2][mid - parts[1][1]] - parts[3][2][mid - parts[3][1]]).mean())
    print('OK %s: %dx%d written to %s; mean disagreement in the joins (0-255): vertical %.1f / %.1f, horizontal %.1f / %.1f' % (a.isle, W, W, a.o, dv[0], dv[1], dh[0], dh[1]))
    print('Identical quarters give 0. Over about 12 the quarters drew different things in the overlap: look at the join, repaint that quarter.')
