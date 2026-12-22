#!/usr/bin/env python3
"""Paint one authored Acts 2-5 floor plan (qok-floorplan-v1) in the Act 1 dungeon style.

  render_plan.py emberMines-f1 [more floors...] [--crop x0,y0,x1,y1] [--out DIR] [--q 85]

The wall/floor picture is Act 1's: `render_dungeon_material_map.py` is imported and its own
functions build the organic boundary field (`floor_field`: blur + warp + neck/speck/shadow passes),
sample the materials (`sample_patched`, `grade`, `temper`) and seat props (`paste_props`). The
body of `paint()` follows that module's `render()` step for step (lighting, cel steps, face band,
cast shadow, rubble base, outline, grain). What is new, because Act 1 has none of it:

  * terrain beyond rock/floor, per `d2common.DUNGEONS[...]['hazards']`: lava pools, chasms, pillars.
    Each gets its own organic edge on the plan grid, and THE COLLISION MASK IS CUT FROM THE SAME
    FIELDS (one boundary, two consumers: the picture and `-walk.png`).
  * a mouth on any side of the map: the corridor runs off the picture's edge into daylight.
  * live props: chests, crystals and the boss are runtime sprites (they change state), so only
    their contact shadows are baked. Stairs never change and are baked with Act 1's own sprites.
  * an OVER layer: the part of a pillar that stands above its base cell, as a small atlas the
    runtime depth-sorts against the hero (she walks behind a pillar, never under the floor).

BUILT dungeons (d2common.BUILT / style_of; `--style built|organic` forces one): a built structure
is not a cave. Its wall/floor boundary and every hazard edge are the plan's CELL GRID (a signed
distance ramp, straight edges, square corners), walls are laid masonry (cut blocks on the top, a
coping along every top edge, brick courses on a south-facing face), a drop is a straight cut ledge
with a coursed drop face, and lighting contours come from a chessboard distance so they stay square.
The walk mask is still cut from that same field. Organic dungeons render byte-identically.

Outputs in <out>:  <floor>-material.webp  <floor>-walk.png  <floor>-over.webp (if any)  <floor>.art.json
"""
import argparse, json, os, resource, sys, time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
import d2common as C
import render_dungeon_material_map as R


def _h32(ix, iy, seed):
    """Bit-identical to R._h, ~2.5x faster (see scripts/acts/dungeons/render_floors.py in the
    prototype branch: array_equal on 9 M coords incl. negatives)."""
    u = np.uint32
    h = (ix.astype(u) * u(374761393) + iy.astype(u) * u(668265263)
         + u((int(seed) * 1442695041) & 0xFFFFFFFF)) & u(0x7FFFFFFF)
    h = ((h ^ (h >> u(13))) * u(1274126177)) & u(0x7FFFFFFF)
    return ((h ^ (h >> u(16))) & u(0xFFFFFF)).astype(np.float32) / float(0xFFFFFF)


def _vnoise_table(wx, wy, scale, seed):
    """R.vnoise with the four corner hashes read from one small table of the lattice points the
    floor touches, instead of hashing every pixel four times. Same numbers bit for bit (the hash
    is a function of the integer lattice point only); about half of a floor's render time."""
    if (getattr(wx, "ndim", 0) == 2 and getattr(wy, "shape", None) == wx.shape and wx.shape[0] > 1
            and wx.shape[1] > 1 and not os.environ.get("D2_SLOW_NOISE2")
            and (wx == wx[:1]).all() and (wy == wy[:, :1]).all()):
        # x depends on the column only and y on the row only (the usual pixel grid): blend along x
        # once per lattice row, then along y. The same float32 operations on the same values in
        # the same order as the per-pixel form, so the same numbers bit for bit; ~6x faster.
        fx, fy = wx[0] / scale, wy[:, 0] / scale
        ix, iy = np.floor(fx).astype(np.int64), np.floor(fy).astype(np.int64)
        rx, ry = (fx - ix).astype(np.float32), (fy - iy).astype(np.float32)
        sx, sy = rx * rx * (3 - 2 * rx), ry * ry * (3 - 2 * ry)
        x0, y0 = int(ix.min()), int(iy.min())
        nx, ny = int(ix.max()) - x0 + 2, int(iy.max()) - y0 + 2
        gy, gx = np.mgrid[y0:y0 + ny, x0:x0 + nx]
        T = _h32(gx, gy, seed)
        jx, jy = (ix - x0).astype(np.intp), (iy - y0).astype(np.intp)
        P = T[:, jx] * (1 - sx) + T[:, jx + 1] * sx
        out = P[jy]
        out *= (1 - sy)[:, None]
        out += P[jy + 1] * sy[:, None]
        return out
    fx, fy = wx / scale, wy / scale
    ix, iy = np.floor(fx).astype(np.int64), np.floor(fy).astype(np.int64)
    rx, ry = (fx - ix).astype(np.float32), (fy - iy).astype(np.float32)
    del fx, fy
    sx, sy = rx * rx * (3 - 2 * rx), ry * ry * (3 - 2 * ry)
    del rx, ry
    x0, y0 = int(ix.min()), int(iy.min())
    nx, ny = int(ix.max()) - x0 + 2, int(iy.max()) - y0 + 2
    if nx * ny > max(4096, ix.size // 3):                         # lattice as fine as the pixels: no gain
        a, b = _h32(ix, iy, seed), _h32(ix + 1, iy, seed)
        c, d = _h32(ix, iy + 1, seed), _h32(ix + 1, iy + 1, seed)
    else:
        gy, gx = np.mgrid[y0:y0 + ny, x0:x0 + nx]
        T = _h32(gx, gy, seed).ravel()
        j = ((iy - y0) * nx + (ix - x0)).astype(np.intp)
        a, b, c, d = T[j], T[j + 1], T[j + nx], T[j + nx + 1]
        del j
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy


BIG_BLUR = 48.0        # master px: from here a blur is a lighting field, not a boundary


def _fast_blur(a, sigma):
    """R.blur's separable kernel and edge padding in scipy's C loop (float diff <= 1.5e-6).
    A WIDE blur (sigma >= BIG_BLUR; only lighting uses those: depth, light pools, deep rock,
    glow) is taken on a 4x or 8x area-reduced copy and brought back bilinearly: the result is
    band-limited far below that sampling, and the kernel is 4-8x shorter on 16-64x fewer pixels.
    Measured on a floor against the exact blur: walk mask identical, picture within 0.2 levels on
    average once smoothed (cel-step contours move by a pixel). Every blur that decides WHERE a wall or a
    hazard edge is (sigma under a cell) still runs exactly."""
    if sigma <= 0:
        return a.astype(np.float32)
    if sigma >= BIG_BLUR and min(a.shape) >= 256 and os.environ.get("D2_EXACT_BLUR") != "1":
        k = 8 if sigma >= 160 else 4
        H, W = a.shape
        ph, pw = (-H) % k, (-W) % k
        ap = np.pad(a.astype(np.float32), ((0, ph), (0, pw)), mode="edge")
        sm = ap.reshape((H + ph) // k, k, (W + pw) // k, k).mean(axis=(1, 3), dtype=np.float32)
        del ap
        sb = _fast_blur_exact(sm, sigma / k)
        up = Image.fromarray(sb, "F").resize((W + pw, H + ph), Image.Resampling.BILINEAR)
        return np.asarray(up)[:H, :W].copy()
    return _fast_blur_exact(a, sigma)


def _fast_blur_exact(a, sigma):
    r = int(np.ceil(3.0 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2).astype(np.float32)
    k /= k.sum()
    cur = ndimage.correlate1d(a.astype(np.float32), k, axis=1, mode="nearest")
    return ndimage.correlate1d(cur, k, axis=0, mode="nearest")


class _FastNd:
    """scipy.ndimage for the Act 1 renderer, with its disc erosions / dilations / closings done by
    a Euclidean distance transform. Same result bit for bit (a pixel survives erosion by a disc of
    radius r exactly when its nearest background pixel is farther than r; scipy's border is
    background, hence the one-pixel pad), but O(N) instead of O(N r^2): on a floor this was 45% of
    the render time. Anything that is not a centred disc goes to scipy unchanged."""

    def __getattr__(self, name):
        return getattr(ndimage, name)

    @staticmethod
    def _disc(st):
        if st is None or getattr(st, "ndim", 0) != 2 or st.shape[0] != st.shape[1] or st.shape[0] % 2 == 0 or st.shape[0] < 7:
            return None
        r = st.shape[0] // 2
        gy, gx = np.mgrid[-r:r + 1, -r:r + 1]
        return r if np.array_equal(np.asarray(st, bool), gx * gx + gy * gy <= r * r) else None

    def binary_erosion(self, a, structure=None, *args, **kw):
        r = self._disc(structure)
        if r is None or args or kw:
            return ndimage.binary_erosion(a, structure, *args, **kw)
        d = ndimage.distance_transform_edt(np.pad(np.asarray(a, bool), 1))[1:-1, 1:-1]
        return d > r

    def binary_dilation(self, a, structure=None, *args, **kw):
        r = self._disc(structure)
        if r is None or args or kw:
            return ndimage.binary_dilation(a, structure, *args, **kw)
        a = np.asarray(a, bool)
        if not a.any():
            return a.copy()
        return ndimage.distance_transform_edt(~a) <= r

    def binary_closing(self, a, structure=None, *args, **kw):
        r = self._disc(structure)
        if r is None or args or kw:
            return ndimage.binary_closing(a, structure, *args, **kw)
        return self.binary_erosion(self.binary_dilation(a, structure), structure)


R._h = _h32
R.blur = _fast_blur
if os.environ.get("D2_SLOW_NOISE") != "1":
    R.vnoise = _vnoise_table
if os.environ.get("D2_SLOW_MORPH") != "1":
    R.ndimage = _FastNd()

KIND = {"stairsPrev": "stairsUp", "stairsNext": "stairsDown"}
POCKET = {"chest", "save", "boss", "sign", "stairsUp", "stairsDown"}      # get a prop pocket in the field
SHADOW = {"chest": (0.34, 0.86), "save": (0.26, 0.90), "sign": (0.34, 0.86), "boss": (0.80, 0.98)}
CAP_MB = 1.6
ATLAS_W = 2040


def norm_assets(plan):
    out = []
    for a in plan["assets"]:
        k = KIND.get(a["kind"], a["kind"])
        out.append(dict(a, kind=k))
    return out


def wall_rows(plan, cfg=None):
    """Rock vs everything else, with every mouth's corridor carried on to the map edge.
    `cfg['rock']` names plan characters that are painted as plain rock (a cracked wall is a wall
    until the mechanic module breaks it)."""
    rock = set("#") | set((cfg or {}).get("rock", ""))
    rows = [["#" if c in rock else "." for c in r] for r in plan["rows"]]
    for m in plan["assets"]:
        if m["kind"] != "mouth":
            continue
        cells, run, _ = C.mouth_cells(plan, m)
        for x, y in cells + run:
            rows[y][x] = "."
    return ["".join(r) for r in rows]


def organic(cells, cyi, cxi, xx, yy, px, seed, k=0.30, amp=0.40):
    up = cells.astype(np.float32)[cyi, cxi]
    f = R.blur(up, px * k)
    del up
    warp = (R.fbm(xx, yy, px * 2.2, seed) - 0.5) * 2.0
    gate = np.clip(4.0 * f * (1.0 - f), 0.0, 1.0)
    return np.clip(f + warp * amp * gate, 0.0, 1.0)


# ── BUILT mode (d2common.BUILT): a built structure is drawn on the plan's cell grid ──────────────
# Owner, 7 Dec: built dungeons have right angles and brick walls. Every boundary (wall/floor, a
# drop, a lava channel) is the cell grid itself: a signed distance to the cells' edge, turned into
# a ramp with the organic field's own slope at 0.5, so everything downstream that reads `fw` / `hz`
# (the 0.5 cut, the outline, the walk mask) sees the same kind of field it always did, only
# straight. Lighting fields that the organic path takes by blurring (depth, light pool, the dark
# deep rock) are taken from a CHESSBOARD distance instead, so their cel-step contours are
# rectilinear too: a Gaussian blur of a corner rounds every contour into a blob.
SD_SLOPE = 1.17        # fw per cell of distance at the edge = 1/(sqrt(2 pi) 0.34): floor_field's blur
HZ_SLOPE = 1.33        # the same for organic()'s k=0.30 hazard blur
COURSE = 0.95 / 4      # brick course height, cells: four courses to a wall face (R.FACE_H_CELLS)
BRICK = 0.5            # brick length, cells
SLAB_W, SLAB_H = 1.0, 0.5     # the cut blocks of a wall top, cells (alternate rows offset half a block)
BLOCK_CALM = 0.45      # rock grain left inside a dressed block or brick
CAP = 0.28             # a wall top keeps at least this much cap above its face (one-cell walls)
SUB = 16               # chessboard-distance sampling, per cell
DIAG_MIN = 3           # built_diag: a staircase of at least this many single-cell steps is one 45 degree wall


def grid_mask(cells, W, H, px):
    ch, cw = cells.shape
    cx = np.minimum((np.arange(W) / px).astype(np.int64), cw - 1)
    cy = np.minimum((np.arange(H) / px).astype(np.int64), ch - 1)
    return cells[cy[:, None], cx[None, :]]


# ── built_diag (d2common table, owner 7 Dec "Keep 8 sides, straight 45 degree walls") ─────────────
# A tower ring drawn as an octagon is a staircase of single cells on its diagonals. Where such a
# staircase runs at least DIAG_MIN steps, each step's protruding corner ("tooth") of the SOLID side
# is cut off along the line through the other side's step corners: the edge becomes one straight
# 45 degree line, and the solid side only ever loses ground (walls / hazards shrink, floor never
# does). Shorter notches keep their square corners. The cut is made on the cell set before any
# field is taken, so the picture, the coping, the faces and the walk mask all see the same line.
CORNERS = ((-1, -1), (1, -1), (-1, 1), (1, 1))      # the exposed corner of a tooth: TL TR BL BR


def diag_teeth(solid, min_run=DIAG_MIN):
    """{corner: bool cells} of solid cells whose `corner` is cut off: teeth of a 45 degree
    staircase at least `min_run` steps long. Off the plan counts as not solid."""
    ch, cw = solid.shape
    S = np.pad(solid, 1, constant_values=False)
    at = lambda c, r: S[r + 1, c + 1]
    out = {}
    for dx, dy in CORNERS:
        tooth = np.zeros((ch, cw), bool)
        for r in range(ch):
            for c in range(cw):
                tooth[r, c] = at(c, r) and not at(c + dx, r) and not at(c, r + dy) and not at(c + dx, r + dy)
        # the next step along the staircase sits one cell across, one cell back: (c - dx, r + dy),
        # with the cell (c - dx, r) solid between them (a staircase, not a chain of loose corners)
        link = lambda c, r: (0 <= c - dx < cw and 0 <= r + dy < ch and tooth[r + dy, c - dx] and at(c - dx, r))
        keep = np.zeros((ch, cw), bool)
        for r in range(ch):
            for c in range(cw):
                if not tooth[r, c]:
                    continue
                pc, pr = c + dx, r - dy                      # the step before this one
                if 0 <= pc < cw and 0 <= pr < ch and tooth[pr, pc] and at(c, pr):
                    continue                                 # not the head of its run
                run = [(c, r)]
                while link(*run[-1]):
                    run.append((run[-1][0] - dx, run[-1][1] + dy))
                if len(run) >= min_run:
                    for (c_, r_) in run:
                        keep[r_, c_] = True
        out[(dx, dy)] = keep
    tot = sum(v.astype(np.int32) for v in out.values())
    for k in out:                                            # a cell cut from two corners would vanish: keep it square
        out[k] &= tot < 2
    return out


def diag_px(teeth, W, H, px):
    """The cut-off triangles as a pixel mask (W x H, px per cell): the half of a tooth cell on the
    far side of the line through the two cell corners next to its exposed corner."""
    any_ = next(iter(teeth.values()))
    ch, cw = any_.shape
    cx = np.minimum((np.arange(W) / px).astype(np.int64), cw - 1)
    cy = np.minimum((np.arange(H) / px).astype(np.int64), ch - 1)
    u = (np.arange(W) + 0.5) / px - cx
    v = (np.arange(H) + 0.5) / px - cy
    tri = np.zeros((H, W), bool)
    for (dx, dy), t in teeth.items():
        if not t.any():
            continue
        du = np.abs(u - (dx + 1) * 0.5)
        dv = np.abs(v - (dy + 1) * 0.5)
        tri |= t[cy[:, None], cx[None, :]] & ((du[None, :] + dv[:, None]) < 1.0)
    return tri


def diag_apply(m, diag, W, H, px):
    """diag = (teeth, shrink): shrink True when the teeth are cells of the mask's own set (it loses
    them), False when they are cells of its complement (the mask gains them)."""
    teeth, shrink = diag
    tri = diag_px(teeth, W, H, px)
    return (m & ~tri) if shrink else (m | tri)


def grid_sd(cells, W, H, px, diag=None):
    """Signed Euclidean distance in master px to the edge of a set of plan cells (+ inside). The
    zero line is the cell grid itself: straight edges, square corners (45 degree runs with `diag`)."""
    m = grid_mask(cells, W, H, px)
    if diag is not None:
        m = diag_apply(m, diag, W, H, px)
    big = float(W + H)
    din = ndimage.distance_transform_edt(m).astype(np.float32) if (~m).any() else np.full(m.shape, big, np.float32)
    dout = ndimage.distance_transform_edt(~m).astype(np.float32) if m.any() else np.full(m.shape, big, np.float32)
    return np.where(m, din - 0.5, 0.5 - dout).astype(np.float32)


def grid_ramp(cells, W, H, px, slope, diag=None):
    return np.clip(0.5 + grid_sd(cells, W, H, px, diag) * (slope / px), 0.0, 1.0).astype(np.float32)


def chess_sd(cells, W, H, diag=None):
    """Signed chessboard distance in cells to the edge of a set of plan cells (+ inside), sampled
    SUB times a cell and brought up to the master bilinearly. Its level sets are squares."""
    m = np.repeat(np.repeat(cells, SUB, axis=0), SUB, axis=1)
    if diag is not None:
        m = diag_apply(m, diag, m.shape[1], m.shape[0], SUB)
    big = float(m.shape[0] + m.shape[1])
    din = ndimage.distance_transform_cdt(m, metric="chessboard").astype(np.float32) if (~m).any() else np.full(m.shape, big, np.float32)
    dout = ndimage.distance_transform_cdt(~m, metric="chessboard").astype(np.float32) if m.any() else np.full(m.shape, big, np.float32)
    sd = np.where(m, din - 0.5, 0.5 - dout) / SUB
    return np.asarray(Image.fromarray(sd.astype(np.float32), "F").resize((W, H), Image.Resampling.BILINEAR)).copy()


def built_field(wrows, diag=False):
    """floor_field() for a built dungeon: the wall/floor boundary is the plan's cell grid. No
    pruning, warping, neck trimming or prop pockets: the plan is the building. `diag`: long
    staircases of wall become 45 degree walls (built_diag)."""
    import types
    cw, ch = len(wrows[0]), len(wrows)
    Ww, Hw = cw * R.PX, ch * R.PX
    W, H = int(round(Ww * R.LATTICE_SCALE)), int(round(Hw * R.LATTICE_SCALE))
    px = W / cw
    opn = np.array([[c != "#" for c in r] for r in wrows], bool)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dg = (diag_teeth(~opn), False) if diag else None              # the wall's teeth: the open side gains them
    sd = grid_sd(opn, W, H, px, dg)
    fw = np.clip(0.5 + sd * (SD_SLOPE / px), 0.0, 1.0).astype(np.float32)
    return types.SimpleNamespace(fw=fw, sd=sd, prot=np.zeros((H, W), np.float32), xx=xx, yy=yy, px=px,
                                 W=W, H=H, Ww=Ww, Hw=Hw, cw=cw, ch=ch, sdc=chess_sd(opn, W, H, dg), open=opn,
                                 diag=int(sum(v.sum() for v in dg[0].values())) if dg else 0, teeth=dg[0] if dg else None)


def _phi(x):
    from scipy.special import ndtr
    return ndtr(x).astype(np.float32)


def patched_blocks(mat, X, Y, bi, bj, seed, calm=1.0, tone=0.0):
    """The material sampled with its own offset per block (bi, bj): a texture seam can only fall
    on a joint, where the mortar hides it (R.sample_patched does the same on an irregular grid).
    `calm` < 1 pulls each block toward the material's mean (a dressed stone reads by its shape, not
    by the rock grain inside it); `tone` varies each block's value by up to +-tone/2."""
    h, w = mat.shape[:2]
    ox = _h32(bi, bj, seed) * float(w)
    oy = _h32(bi, bj, seed + 1) * float(h)
    t = mat[np.mod((Y + oy).astype(np.int64), h), np.mod((X + ox).astype(np.int64), w)].astype(np.float32)
    if calm != 1.0:
        m = mat.reshape(-1, mat.shape[-1]).mean(axis=0).astype(np.float32)
        t = m + (t - m) * calm
    if tone:
        t *= (1.0 + tone * (_h32(bi, bj, seed + 2) - 0.5))[..., None]
    return t


def brick_layout(X, U, px, row, course=COURSE, brick=BRICK):
    """A running bond. X master px across, U cells UP from the course line at the face's foot,
    `row` an integer per wall (varies the bond). Returns (brick i, course k, shade multiplier)."""
    t = U / course
    k = np.floor(t)
    fy = t - k
    ki = k.astype(np.int64)
    off = np.where(((ki + row) & 1) == 1, 0.5, 0.0)
    s = X / px / brick + off
    bi = np.floor(s)
    fx = s - bi
    dy = np.minimum(fy, 1.0 - fy) * course
    dx = np.minimum(fx, 1.0 - fx) * brick
    mort = np.clip(1.0 - np.minimum(dx, dy) / 0.022, 0.0, 1.0)
    lit = np.clip(1.0 - (1.0 - fy) * course / 0.030, 0.0, 1.0) * (1.0 - mort)   # each brick's upper arris
    low = np.clip(1.0 - fy * course / 0.040, 0.0, 1.0) * (1.0 - mort)           # and its shaded underside
    side = np.clip(1.0 - fx * brick / 0.030, 0.0, 1.0) * (1.0 - mort)           # lit left end
    mul = (1.0 + 0.22 * lit + 0.10 * side - 0.16 * low) * (1.0 - 0.66 * mort)
    return bi.astype(np.int64), ki + 97 * row, mul.astype(np.float32)


BUILT_TILES = ("wallface", "walltop")    # optional painted tiles a built dungeon's material folder may carry
TOP_CELLS = 2.0        # mat-walltop.png spans this many cells each way


def face_tile(mat, X, D, px):
    """Sample mat-wallface.png, a painted strip of wall face that tiles left to right. Its height is
    the face band (R.FACE_H_CELLS of a cell); its BOTTOM row sits on the floor line. D = cells UP
    from the floor line (a wall face) or, negative, cells DOWN from a ledge's lip (a drop face,
    where the strip repeats downward from its top row)."""
    th, tw = mat.shape[:2]
    k = th / (R.FACE_H_CELLS * px)                                   # tile px per master px
    tx = np.mod((X * k).astype(np.int64), tw)
    ty = np.where(D >= 0, np.clip((th - 1 - D * px * k).astype(np.int64), 0, th - 1),
                  np.mod((-D * px * k).astype(np.int64), th))
    return mat[ty, tx].astype(np.float32)


def top_tile(mat, X, Y, px):
    """Sample mat-walltop.png, a seamless square of wall top that spans TOP_CELLS x TOP_CELLS cells,
    registered to the cell grid (paint its block joints on whole or half cells)."""
    th, tw = mat.shape[:2]
    return mat[np.mod((Y * (th / (TOP_CELLS * px))).astype(np.int64), th),
               np.mod((X * (tw / (TOP_CELLS * px))).astype(np.int64), tw)].astype(np.float32)


def slab_layout(X, Y, px):
    """The cut blocks of a wall top on the cell grid: SLAB_W x SLAB_H, alternate rows offset half."""
    v = Y / px / SLAB_H
    j = np.floor(v)
    fy = v - j
    ji = j.astype(np.int64)
    off = np.where((ji & 1) == 1, 0.5, 0.0)
    u = X / px / SLAB_W + off
    i = np.floor(u)
    fx = u - i
    d = np.minimum(np.minimum(fx, 1.0 - fx) * SLAB_W, np.minimum(fy, 1.0 - fy) * SLAB_H)
    joint = np.clip(1.0 - d / 0.024, 0.0, 1.0)
    lit = np.clip(1.0 - np.minimum(fx * SLAB_W, fy * SLAB_H) / 0.03, 0.0, 1.0) * (1.0 - joint)
    mul = (1.0 + 0.14 * lit) * (1.0 - 0.55 * joint)
    return i.astype(np.int64), ji, mul.astype(np.float32)


def built_face(a, px):
    """Wall pixels that show a front face: within R.FACE_H_CELLS above floor, and with at least
    CAP of wall top left above them (a one-cell wall is a face under a thin coping, not all face)."""
    face_h = max(2, int(px * R.FACE_H_CELLS))
    wall = a < 0.5
    return wall & (R.shift(a, face_h) >= 0.5) & (R.shift(wall.astype(np.float32), -max(2, int(px * CAP))) >= 0.5)


def built_walls(img, a, wall, fld, bface, bmul, slab_mul, drop, px, face_dark=0.36):
    """The organic path's top / face / cast-shadow step for a built wall: cut blocks on the top, a
    clean coping along every top edge, laid courses on the face, a straight shadow at its foot."""
    face = bface.astype(np.float32)
    top = np.clip(wall - face, 0.0, 1.0)
    img *= ((1.0 + 0.34 * top) * np.where(top > 0, slab_mul, 1.0))[..., None]
    fi = np.nonzero(bface)
    img[fi] *= ((1.0 - face_dark) * bmul)[:, None]
    lip = max(2, int(px * 0.045))
    under = bface & ~(R.shift(face, -lip) >= 0.5)                # the face's first rows, under the coping's overhang
    img *= (1.0 - 0.38 * under)[..., None]
    coping = (top > 0.5) & (R.shift(face, lip) >= 0.5)           # the top's south arris, above the face
    arris = (top > 0.5) & (fld.sd > -0.05 * px)                  # and every other edge where the top meets floor
    img *= (1.0 + 0.36 * coping + 0.24 * (arris & ~coping))[..., None]
    cast = R.blur(np.clip(a * R.shift(wall, -drop), 0.0, 1.0), px * 0.06)
    img *= (1.0 - 0.58 * cast)[..., None]
    np.clip(img, 0, 255, out=img)
    return face, top


def hazard_cells(plan, chars, wrows):
    """Cells of this hazard, plus the rock cells touching them: the hazard then runs right up to
    the rock's own painted edge instead of leaving a sliver of floor between two warped lines."""
    H, W = plan["height"], plan["width"]
    hz = np.array([[c in chars for c in r] for r in plan["rows"]], bool)
    rock = np.array([[c == "#" for c in r] for r in wrows], bool)
    return hz | (rock & ndimage.binary_dilation(hz, np.ones((3, 3), bool)))


def void_fill(cfg, mats, xx, yy, px):
    """What is seen down a drop. dark: a cave chasm. sky: open air round a tower (soft cloud,
    which is also most of such a floor's area, so it must compress). tex: the sheet's accent."""
    style = cfg.get("void_style", "dark")
    if style == "sky":
        lo, hi = (np.array(c, np.float32) for c in cfg["sky"])
        c1 = np.clip((R.fbm(xx, yy, px * 6.0, 77) - 0.40) / 0.32, 0.0, 1.0)
        c2 = np.clip((R.fbm(xx, yy, px * 1.8, 78) - 0.48) / 0.40, 0.0, 1.0)
        t = np.clip(c1 * 0.75 + c1 * c2 * 0.45, 0.0, 1.0)
        return lo[None, None, :] + (hi - lo)[None, None, :] * t[..., None]
    if style == "tex":
        tex, _ = R.sample_patched(mats["accent"].astype(np.float32), xx, yy, px, 79, patch=7.0)
        return tex * float(cfg.get("void_gain", 0.8))
    void = np.array(cfg.get("void", (8, 7, 10)), np.float32)
    fog = (R.fbm(xx, yy, px * 3.0, 77) - 0.5) * 10.0
    return void[None, None, :] + fog[..., None]


SIDES = {"N": (0, -1), "S": (0, 1), "W": (-1, 0), "E": (1, 0)}
RAIL_OFF = 0.19        # rail centre line, cells from the track's centre line (told to the cart module)


def rail_routes(plan, chars):
    """Every piece of track as a polyline in cell units. Track runs through cell centres; a cell
    joined on two opposite sides is straight, on two adjacent sides a quarter circle about their
    shared corner, and a junction carries every pairing of its sides. Returns [(cell, pts)]."""
    rows, W, H = plan["rows"], plan["width"], plan["height"]
    on = lambda x, y: 0 <= x < W and 0 <= y < H and rows[y][x] in chars
    out = []
    for y in range(H):
        for x in range(W):
            if not on(x, y):
                continue
            con = [k for k, (dx, dy) in SIDES.items() if on(x + dx, y + dy)]
            if len(con) == 1:                                  # a dead end runs to the far edge (the buffer stop stands beyond it)
                con.append({"N": "S", "S": "N", "W": "E", "E": "W"}[con[0]])
            if not con:
                con = ["W", "E"]
            for i in range(len(con)):
                for j in range(i + 1, len(con)):
                    a, b = SIDES[con[i]], SIDES[con[j]]
                    pa = (x + 0.5 + a[0] * 0.5, y + 0.5 + a[1] * 0.5)
                    pb = (x + 0.5 + b[0] * 0.5, y + 0.5 + b[1] * 0.5)
                    if a[0] == -b[0] and a[1] == -b[1]:
                        pts = [(pa[0] + (pb[0] - pa[0]) * t / 8.0, pa[1] + (pb[1] - pa[1]) * t / 8.0) for t in range(9)]
                    else:
                        cx_, cy_ = x + 0.5 + (a[0] + b[0]) * 0.5, y + 0.5 + (a[1] + b[1]) * 0.5
                        a0 = np.arctan2(pa[1] - cy_, pa[0] - cx_); a1 = np.arctan2(pb[1] - cy_, pb[0] - cx_)
                        if a1 - a0 > np.pi: a1 -= 2 * np.pi
                        if a0 - a1 > np.pi: a1 += 2 * np.pi
                        pts = [(cx_ + 0.5 * np.cos(a0 + (a1 - a0) * t / 10.0), cy_ + 0.5 * np.sin(a0 + (a1 - a0) * t / 10.0)) for t in range(11)]
                    out.append(((x, y), pts))
    return out


# ── painted track (owner 10 Dec: the Codex mine-track tiles, review2 job 6b, try2) ──────────────
# The painted tiles are drawn at about a third of the game's gauge (rails 28 px either side of the
# centre of a 376 px tile, i.e. 0.074 cell, against RAIL_OFF 0.19 that the cart module uses), so a
# whole tile cannot be stamped without either breaking the gauge or making each sleeper 1.2 cells
# long. Instead the tile's parts are stamped along the same route polylines as before: the three
# painted sleepers of the straight tile, 3-sliced so their rail plates land on +-RAIL_OFF and their
# ends on the old sleeper length, and the painted rail cross-section swept along both rail lines.
RAIL_ART = os.environ.get("D2_RAIL_ART", os.path.join(C.ROOT, "design", "codex-jobs", "review2", "out",
                                                     "mine-track", "mine-track-try2.png"))
RAIL_TILE = (30, 204, 373, 376)        # straight tile in the try2 sheet (x, y, w, h)
RAIL_TIES = ((40, 100), (162, 221), (283, 346))   # x ranges of the three sleepers in the tile
RAIL_Y = (161.0, 217.0)                # rail centre rows in the tile (the tile's gauge)
RAIL_ROWS = (150, 173)                 # one rail's painted cross-section, top edge to dark underside (rail 1)
RAIL_XS = ((100, 156), (224, 282))     # tile columns clear of sleepers, to average the rail profile over
RAIL_SAT = 0.35                        # rail colour saturation kept from the tile (1 = the tile's rust)
TIE_GAIN = 1.18                        # the tile's sleepers are darker than the floor's lamp-lit wood reads at 48 px
_rail_art = None


def rail_art():
    """(sleepers, profile) cut from the painted tile, or None when the sheet is missing.
    sleepers: list of (rgba float32 HxWx4, y0, y1) in tile rows; profile: rows x 3 float32."""
    global _rail_art
    if _rail_art is not None:
        return _rail_art or None
    if not os.path.exists(RAIL_ART):
        _rail_art = False
        return None
    x0, y0, w, h = RAIL_TILE
    t = np.asarray(Image.open(RAIL_ART).convert("RGB").crop((x0, y0, x0 + w, y0 + h))).astype(np.float32)
    dirt = np.median(np.concatenate([t[:60].reshape(-1, 3), t[-50:].reshape(-1, 3)]), 0)
    ties = []
    for a, b in RAIL_TIES:
        c = t[:, a:b]
        far = np.sqrt(((c - dirt) ** 2).sum(-1)) > 38.0           # sleeper, plates and rails, not dirt
        far[int(RAIL_ROWS[0]) - 4:int(RAIL_Y[1]) + 14] = True        # the rails between the plates count as sleeper
        far = ndimage.binary_opening(far, iterations=2)
        lab, n = ndimage.label(far)
        if n == 0:
            continue
        big = lab == (1 + int(np.argmax(ndimage.sum(far, lab, range(1, n + 1)))))
        big = ndimage.binary_fill_holes(big)
        rows = np.where(big.any(1))[0]
        al = ndimage.gaussian_filter(big.astype(np.float32), 0.8)
        ties.append((np.dstack([np.clip(c * TIE_GAIN, 0, 255), al * 255.0]).astype(np.float32), float(rows.min()), float(rows.max() + 1)))
    cols = np.concatenate([np.arange(a, b) for a, b in RAIL_XS])
    prof = t[RAIL_ROWS[0]:RAIL_ROWS[1]][:, cols].mean(1)
    # at 48 px a cell the rail is ~5 px wide and the tile's rust averages to brown: keep its light
    # profile (bright top, dark underside) but pull the hue most of the way back to steel
    g = prof.mean(1, keepdims=True)
    prof = g + (prof - g) * RAIL_SAT
    _rail_art = (ties, prof) if ties else False
    return _rail_art or None


def _stamp_tie(lay, tie, q, tan, half, thick, px):
    """Alpha-over one painted sleeper into `lay` (H x W x 4 float, straight alpha 0..255).
    q: centre in cells, tan: track direction; the sleeper runs across the track, `half` cells
    either side, `thick` cells along it. Tile rows map piecewise: end -> -half, rail 1 -> -RAIL_OFF,
    rail 2 -> +RAIL_OFF, end -> +half (the plates stay on the rails, the ends stretch or shrink)."""
    img, ya, yb = tie
    th, tw = img.shape[:2]
    tx, ty = tan; n = max(1e-6, (tx * tx + ty * ty) ** 0.5); tx, ty = tx / n, ty / n
    nx, ny = -ty, tx
    r = (half + thick) * px + 2
    cx, cy = q[0] * px, q[1] * px
    X0, X1 = int(max(0, np.floor(cx - r))), int(min(lay.shape[1], np.ceil(cx + r) + 1))
    Y0, Y1 = int(max(0, np.floor(cy - r))), int(min(lay.shape[0], np.ceil(cy + r) + 1))
    if X1 <= X0 or Y1 <= Y0:
        return
    X, Y = np.meshgrid(np.arange(X0, X1, dtype=np.float32) + 0.5, np.arange(Y0, Y1, dtype=np.float32) + 0.5)
    dx, dy = (X - cx) / px, (Y - cy) / px
    al_, pp = dx * tx + dy * ty, dx * nx + dy * ny             # along the track, across it (cells)
    r1, r2 = RAIL_Y
    mid = (r1 + r2) * 0.5
    sy = np.where(pp < -RAIL_OFF, r1 - (-pp - RAIL_OFF) / max(1e-6, half - RAIL_OFF) * (r1 - ya),
         np.where(pp > RAIL_OFF, r2 + (pp - RAIL_OFF) / max(1e-6, half - RAIL_OFF) * (yb - r2),
                  mid + pp / RAIL_OFF * (r2 - mid)))
    sx = (tw - 1) * 0.5 + al_ / (2.0 * thick) * tw
    ok = (sy >= 0) & (sy <= th - 1) & (sx >= 0) & (sx <= tw - 1) & (np.abs(pp) <= half) & (np.abs(al_) <= thick)
    if not ok.any():
        return
    src = np.stack([ndimage.map_coordinates(img[..., k], [sy, sx], order=1, mode="nearest") for k in range(4)], -1)
    a = (src[..., 3] / 255.0) * ok
    dst = lay[Y0:Y1, X0:X1]
    da = dst[..., 3] / 255.0
    oa = a + da * (1 - a)
    rgb = (src[..., :3] * a[..., None] + dst[..., :3] * (da * (1 - a))[..., None]) / np.maximum(oa, 1e-6)[..., None]
    lay[Y0:Y1, X0:X1] = np.dstack([rgb, oa * 255.0])


def draw_rails(plan, cfg, px, W, H):
    """Rails as a master-size RGBA layer: (trestle timbers,) sleepers, then the two rails.
    Painted (the Codex track tiles, see rail_art) when the sheet is there, else drawn in code.
    Returns a float RGBA array or None."""
    art = rail_art() if not os.environ.get("D2_CODE_RAILS") else None
    if art is None:
        return _draw_rails_code(plan, cfg, px, W, H)
    chars = set(cfg.get("rails", ""))
    routes = rail_routes(plan, chars) if chars else []
    if not routes:
        return None
    ties, prof = art
    tres = set(cfg.get("trestle", ""))
    rows = plan["rows"]
    P = lambda q: (q[0] * px, q[1] * px)

    def offs(pts, off):
        o = []
        for i, q in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            tx, ty = b[0] - a[0], b[1] - a[1]; n = max(1e-6, (tx * tx + ty * ty) ** 0.5)
            o.append(P((q[0] - ty / n * off, q[1] + tx / n * off)))
        return o

    lw = lambda cells: max(1, int(round(px * cells)))
    under = Image.new("RGBA", (W, H), (0, 0, 0, 0))            # trestle beams stay code-drawn (no painted
    d = ImageDraw.Draw(under)                                  # tile at the game's gauge; they sit under the deck)
    for (cell, pts) in routes:
        if rows[cell[1]][cell[0]] in tres:
            for off in (-0.33, 0.33):
                d.line(offs(pts, off), fill=(30, 20, 14, 255), width=lw(0.16), joint="curve")
                d.line(offs(pts, off), fill=(86, 58, 36, 255), width=lw(0.10), joint="curve")
    lay = np.asarray(under).astype(np.float32).copy()
    for (cell, pts) in routes:                                  # painted sleepers, 3 a cell as before
        on_t = rows[cell[1]][cell[0]] in tres
        n = len(pts)
        for k in ((1, 4, 7) if n == 9 else (2, 5, 8)):
            a, b = pts[k - 1], pts[k + 1]
            tie = ties[(cell[0] * 7 + cell[1] * 13 + k * 5) % len(ties)]
            _stamp_tie(lay, tie, pts[k], (b[0] - a[0], b[1] - a[1]), 0.42 if on_t else 0.38, 0.082, px)
    # rails: the painted cross-section swept along both rail lines, one 1 px line per profile row
    rl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(rl)
    width = 0.105                                               # cells, dark underside included (was 0.10)
    nrow = len(prof)
    for (cell, pts) in routes:
        for off in (-RAIL_OFF, RAIL_OFF):
            for i in range(nrow):
                o = off + (i + 0.5 - nrow * 0.5) / nrow * width   # row 0 is the rail's top (north-lit) edge
                c = tuple(int(v) for v in np.clip(prof[i], 0, 255)) + (255,)
                d.line(offs(pts, o), fill=c, width=max(1, int(np.ceil(px * width / nrow)) + 1), joint="curve")
    r = np.asarray(rl).astype(np.float32)
    ra = r[..., 3:4] / 255.0
    la = lay[..., 3:4] / 255.0
    oa = ra + la * (1 - ra)
    rgb = (r[..., :3] * ra + lay[..., :3] * la * (1 - ra)) / np.maximum(oa, 1e-6)
    return np.concatenate([rgb, oa * 255.0], -1).astype(np.float32)


def _draw_rails_code(plan, cfg, px, W, H):
    """The code-drawn track (before 10 Dec), kept as the fallback when the painted sheet is missing
    or D2_CODE_RAILS is set."""
    chars = set(cfg.get("rails", ""))
    routes = rail_routes(plan, chars) if chars else []
    if not routes:
        return None
    tres = set(cfg.get("trestle", ""))
    rows = plan["rows"]
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    P = lambda q: (q[0] * px, q[1] * px)

    def offs(pts, off):
        o = []
        for i, q in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            tx, ty = b[0] - a[0], b[1] - a[1]; n = max(1e-6, (tx * tx + ty * ty) ** 0.5)
            o.append(P((q[0] - ty / n * off, q[1] + tx / n * off)))
        return o

    def tie(q, tan, half, thick, fill, outline):
        tx, ty = tan; n = max(1e-6, (tx * tx + ty * ty) ** 0.5); tx, ty = tx / n, ty / n
        nx, ny = -ty, tx
        c = [(q[0] + nx * half + tx * thick, q[1] + ny * half + ty * thick), (q[0] - nx * half + tx * thick, q[1] - ny * half + ty * thick),
             (q[0] - nx * half - tx * thick, q[1] - ny * half - ty * thick), (q[0] + nx * half - tx * thick, q[1] + ny * half - ty * thick)]
        d.polygon([P(v) for v in c], fill=fill, outline=outline)

    lw = lambda cells: max(1, int(round(px * cells)))
    # trestle: two long beams and cross-braces under the deck
    for (cell, pts) in routes:
        if rows[cell[1]][cell[0]] in tres:
            for off in (-0.33, 0.33):
                d.line(offs(pts, off), fill=(30, 20, 14, 255), width=lw(0.16), joint="curve")
                d.line(offs(pts, off), fill=(86, 58, 36, 255), width=lw(0.10), joint="curve")
    for (cell, pts) in routes:
        on_t = rows[cell[1]][cell[0]] in tres
        n = len(pts)
        for k in ((1, 4, 7) if n == 9 else (2, 5, 8)):
            a, b = pts[k - 1], pts[k + 1]
            h = (cell[0] * 7 + cell[1] * 13 + k * 5) % 9 - 4
            tie(pts[k], (b[0] - a[0], b[1] - a[1]), 0.42 if on_t else 0.36, 0.062,
                (104 + h * 2, 72 + h, 46 + h, 255), (44, 28, 18, 255))
    for (cell, pts) in routes:
        for off in (-RAIL_OFF, RAIL_OFF):
            d.line(offs(pts, off), fill=(34, 34, 40, 255), width=lw(0.10), joint="curve")
    for (cell, pts) in routes:
        for off in (-RAIL_OFF, RAIL_OFF):
            d.line(offs(pts, off), fill=(132, 136, 148, 255), width=lw(0.058), joint="curve")
            d.line(offs(pts, off - 0.008), fill=(196, 200, 210, 255), width=max(1, lw(0.014)), joint="curve")
    return np.asarray(lay).astype(np.float32)


def paint_rock(reg, X, Y, bx, by, rx, ry, hg, tex, px, seed, frost=0.0, tint=1.0):
    """A boulder standing on the floor at (bx,by): an egg, flat under, domed over, lit from the
    upper left in the same cel steps as the walls. Paints into `reg` and returns its body mask."""
    wob = (R.fbm(X, Y, px * 0.40, seed) - 0.5) * 0.22 * px
    wob2 = (R.fbm(X, Y, px * 0.40, seed + 1) - 0.5) * 0.16 * px
    u = (X + wob - bx) / rx
    dv = Y + wob2 - by
    v = np.where(dv > 0, dv / ry, dv / (hg + ry))
    r2 = u * u + v * v
    body = r2 <= 1.0
    sh = (((X - (bx + 0.20 * px)) / (rx * 1.30)) ** 2 + ((Y - (by + 0.10 * px)) / (ry * 1.30)) ** 2)
    reg *= (1.0 - np.clip(1.15 - sh, 0.0, 1.0) * 0.58 * (~body))[..., None]
    up = np.clip(-dv / (hg + ry), 0.0, 1.0)
    l = 0.62 + 0.62 * up - 0.34 * u + 0.10 * (R.fbm(X, Y, px * 0.22, seed + 2) - 0.5)
    l = np.floor(np.clip(l, 0.25, 1.5) * 5.0) / 5.0 + 0.10
    col = tex.astype(np.float32) * (l * 1.55 * tint)[..., None]
    if frost > 0:
        fr = np.clip((up - 0.34 + 0.25 * (R.fbm(X, Y, px * 0.30, seed + 3) - 0.5) - 0.20 * u) / 0.16, 0.0, 1.0) * frost
        col = col * (1 - fr[..., None]) + np.array([232.0, 242.0, 252.0], np.float32) * (0.80 + 0.20 * l)[..., None] * fr[..., None]
    col = np.clip(col, 0, 255)
    er = ndimage.binary_erosion(body, iterations=max(1, int(px * 0.035)))
    col[body & ~er] *= 0.32
    reg[body] = col[body]
    return body


def paint_plates(img, plan, cfg, a, px):
    """Stone slabs let into the floor (one per plate zone): a cut groove, a bevel, a paler face.
    The glyph and its lit state are the mechanic module's; this is the slab it sits on."""
    kinds = set(cfg.get("plate_zones", ()))
    for z in plan.get("zones", []):
        if z.get("kind") not in kinds or "rect" not in z:
            continue
        x0, y0, x1, y1 = z["rect"]
        xa, xb = max(0, int(x0 * px)), min(img.shape[1], int((x1 + 1) * px))
        ya, yb = max(0, int(y0 * px)), min(img.shape[0], int((y1 + 1) * px))
        if xa >= xb or ya >= yb:
            continue
        Y, X = np.mgrid[ya:yb, xa:xb].astype(np.float32)
        dl, dr, dt, db = (X - x0 * px) / px, ((x1 + 1) * px - X) / px, (Y - y0 * px) / px, ((y1 + 1) * px - Y) / px
        dmin = np.minimum(np.minimum(dl, dr), np.minimum(dt, db))
        reg = img[ya:yb, xa:xb]
        ok = a[ya:yb, xa:xb]
        mean = reg.reshape(-1, 3).mean(axis=0)
        face = np.clip((dmin - 0.10) / 0.02, 0.0, 1.0) * ok
        flat = mean[None, None, :] + (reg - mean[None, None, :]) * 0.55
        gain = float(cfg.get("plate_gain", 1.10)) * np.array(cfg.get("plate_tint", (1.0, 1.0, 1.0)), np.float32)
        reg[:] = reg * (1 - face[..., None]) + np.clip(flat * gain[None, None, :], 0, 255) * face[..., None]
        lit = np.clip(1.0 - np.abs(np.minimum(dl, dt) - 0.125) / 0.03, 0.0, 1.0) * (np.minimum(dl, dt) <= np.minimum(dr, db))
        dark = np.clip(1.0 - np.abs(np.minimum(dr, db) - 0.125) / 0.03, 0.0, 1.0) * (np.minimum(dr, db) < np.minimum(dl, dt))
        groove = np.clip(1.0 - np.abs(dmin - 0.07) / 0.035, 0.0, 1.0)
        reg *= ((1.0 + 0.22 * lit * ok) * (1.0 - 0.22 * dark * ok) * (1.0 - 0.55 * groove * ok))[..., None]
        np.clip(reg, 0, 255, out=reg)


def sheet_tiles(did, grid=4, inset=7):
    """The cut tiles of the sheet's accent quadrant (a polished floor drawn as a grid x grid of
    slabs), each without its own joint. The quilted mat-accent.png no longer has them on a grid."""
    sh = Image.open(os.path.join(C.MATROOT, did, f"{did}-materials-sheet.png")).convert("RGB")
    w, h = sh.size
    q = sh.crop((w // 2, h // 2, w, h))
    pw, ph = q.size[0] / grid, q.size[1] / grid
    return [q.crop((int(i * pw) + inset, int(j * ph) + inset, int((i + 1) * pw) - inset, int((j + 1) * ph) - inset))
            for j in range(grid) for i in range(grid)]


def slab_floor(tiles, w, h, tp, seed, target, calm):
    """A w x h master-px piece of polished slab floor: one sheet tile per `tp` px square, each slab
    turned or flipped by its own hash, a cut joint between slabs; graded as the floor material is."""
    cv = Image.new("RGB", (w, h))
    n = int(np.ceil(tp)) + 1
    d = ImageDraw.Draw(cv)
    for tj in range(int(np.ceil(h / tp))):
        for ti in range(int(np.ceil(w / tp))):
            hsh = (ti * 73856093 ^ tj * 19349663 ^ seed * 83492791) & 0x7FFFFFFF
            t = tiles[hsh % len(tiles)]
            if hsh & 16: t = t.transpose(Image.FLIP_LEFT_RIGHT)
            if hsh & 32: t = t.transpose(Image.FLIP_TOP_BOTTOM)
            x0, y0 = int(round(ti * tp)), int(round(tj * tp))
            cv.paste(t.resize((n, n), Image.Resampling.LANCZOS), (x0, y0))
    st = np.asarray(cv).astype(np.float32)
    mean = st.reshape(-1, 3).mean(axis=0)[None, None, :]
    st = mean + (st - mean) * calm
    st = R.grade(st, target)
    # the joints, after grading: a dark cut with a pale arris on the lit (upper, left) side
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
    fx, fy = np.mod(X, tp), np.mod(Y, tp)
    cut = np.clip(1.0 - np.minimum(np.minimum(fx, tp - fx), np.minimum(fy, tp - fy)) / (0.022 * tp), 0.0, 1.0)
    lit = np.clip(1.0 - np.abs(np.minimum(fx, fy) - 0.045 * tp) / (0.014 * tp), 0.0, 1.0)
    st *= ((1.0 - 0.72 * cut) * (1.0 + 0.20 * lit * (1.0 - cut)))[..., None]
    return np.clip(st, 0, 255)


STEP_D, STEP_H = 0.34, 0.17      # a dais step: tread depth and riser height, cells
THRONE_K = 1.45                  # the throne is drawn for a king 2.2 cells tall


def throne_layout(plan, cfg):
    """Where the last floor's dais, carpet and throne go, in cells, from the boss asset alone:
    the dais spans 4.5 cells either side of the boss, from the wall behind it to 1.6 cells in
    front; the carpet runs down the plan's route for as long as that stays in the boss's column."""
    if not cfg.get("throne"):
        return None
    b = next((a for a in plan["assets"] if a["kind"] == "boss" and a.get("throne")), None)
    if not b:
        return None
    rows = plan["rows"]
    opn = C.open_chars(plan["dungeonId"])
    top = b["y"]
    while top - 1 >= 0 and rows[top - 1][b["x"]] in opn:
        top -= 1
    rt = {tuple(c) for c in plan.get("route") or []}
    south = b["y"]
    while (b["x"], south + 1) in rt:
        south += 1
    cx = b["x"] + 0.5
    return dict(cx=cx, top=float(top), dais=(cx - 4.5, float(top), cx + 4.5, b["y"] + 1.6),
                carpet=(cx - 1.5, b["y"] + 0.4, cx + 1.5, south + 0.85),
                chair=(cx - 0.86 * THRONE_K, float(top), cx + 0.86 * THRONE_K, top + 1.45))


def paint_throne(img, L, px, light, wall_m):
    """The Demon King's seat against the wall behind him: a tall spiked back, arm blocks, a
    crimson cushion. Painted whole into the floor picture (nobody can stand behind it)."""
    x0c, y0c, x1c, y1c = L["chair"]
    cx = L["cx"] * px
    base = y1c * px
    seat_top = base - 0.62 * px * THRONE_K
    back_top = (y0c - 1.25 * THRONE_K + 0.55) * px
    xa, xb = int((x0c - 0.4) * px), int((x1c + 0.9) * px)
    ya, yb = max(0, int(back_top - 0.4 * px)), int(base + 0.45 * px)
    w, h = xb - xa, yb - ya
    S = 2
    lay = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    P = lambda x, y: ((x - xa) * S, (y - ya) * S)
    u = px * THRONE_K
    ink = (14, 9, 22, 255)
    lw = max(2, int(0.035 * u * S))
    # floor shadow, thrown right and down
    sh = Image.new("RGBA", lay.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([*P(cx - 0.80 * u, base - 0.30 * u), *P(cx + 1.25 * u, base + 0.30 * u)], fill=(0, 0, 0, 150))
    lay.alpha_composite(sh.filter(ImageFilter.GaussianBlur(0.10 * u * S)))
    d = ImageDraw.Draw(lay)
    # the back: a pointed, three-spiked slab
    bt = back_top
    back = [(cx - 0.66 * u, seat_top + 0.1 * u), (cx - 0.74 * u, bt + 0.62 * u), (cx - 0.60 * u, bt + 0.20 * u), (cx - 0.40 * u, bt + 0.52 * u),
            (cx - 0.22 * u, bt + 0.34 * u), (cx, bt - 0.02 * u), (cx + 0.22 * u, bt + 0.34 * u), (cx + 0.40 * u, bt + 0.52 * u),
            (cx + 0.60 * u, bt + 0.20 * u), (cx + 0.74 * u, bt + 0.62 * u), (cx + 0.66 * u, seat_top + 0.1 * u)]
    d.polygon([P(*q) for q in back], fill=(52, 40, 74, 255), outline=ink)
    d.line([P(*q) for q in back] + [P(*back[0])], fill=ink, width=lw, joint="curve")
    # lit left half of the back
    d.polygon([P(*q) for q in back[:6]] + [P(cx, seat_top + 0.1 * u)], fill=(74, 58, 104, 255))
    d.line([P(*q) for q in back], fill=ink, width=lw, joint="curve")
    # the padded panel and its gold edge
    pan = [(cx - 0.44 * u, seat_top + 0.02 * u), (cx - 0.48 * u, bt + 0.86 * u), (cx, bt + 0.42 * u), (cx + 0.48 * u, bt + 0.86 * u), (cx + 0.44 * u, seat_top + 0.02 * u)]
    d.polygon([P(*q) for q in pan], fill=(112, 30, 54, 255))
    d.polygon([P(*q) for q in pan[:3]] + [P(cx, seat_top + 0.02 * u)], fill=(140, 40, 66, 255))
    d.line([P(*q) for q in pan] + [P(*pan[0])], fill=(196, 152, 70, 255), width=max(2, int(0.030 * u * S)), joint="curve")
    for k in range(4):                                             # buttons
        yy_ = bt + (0.98 + 0.26 * k) * u
        for sx_ in (-0.20, 0.20):
            d.ellipse([*P(cx + sx_ * u - 0.035 * u, yy_ - 0.035 * u), *P(cx + sx_ * u + 0.035 * u, yy_ + 0.035 * u)], fill=(70, 16, 34, 255))
    # a pale gem at the crown of the back
    d.ellipse([*P(cx - 0.085 * u, bt + 0.16 * u), *P(cx + 0.085 * u, bt + 0.33 * u)], fill=(170, 120, 255, 255), outline=ink, width=max(1, lw // 2))
    d.ellipse([*P(cx - 0.05 * u, bt + 0.185 * u), *P(cx + 0.0 * u, bt + 0.24 * u)], fill=(236, 216, 255, 255))
    # seat: cushion top and the dark front
    d.rectangle([*P(cx - 0.62 * u, seat_top), *P(cx + 0.62 * u, base)], fill=(40, 30, 58, 255), outline=ink, width=lw)
    d.rectangle([*P(cx - 0.56 * u, seat_top - 0.10 * u), *P(cx + 0.56 * u, seat_top + 0.26 * u)], fill=(128, 34, 58, 255), outline=ink, width=lw)
    d.rectangle([*P(cx - 0.56 * u, seat_top - 0.10 * u), *P(cx + 0.0 * u, seat_top + 0.08 * u)], fill=(156, 48, 74, 255))
    d.line([P(cx - 0.62 * u, seat_top + 0.30 * u), P(cx + 0.62 * u, seat_top + 0.30 * u)], fill=(196, 152, 70, 255), width=max(2, int(0.028 * u * S)))
    # arms: two blocks with clawed fronts
    for sgn in (-1, 1):
        ax0, ax1 = cx + sgn * 0.58 * u, cx + sgn * 0.86 * u
        l, r = min(ax0, ax1), max(ax0, ax1)
        d.rectangle([*P(l, seat_top - 0.34 * u), *P(r, base)], fill=(46, 36, 66, 255) if sgn > 0 else (62, 48, 88, 255), outline=ink, width=lw)
        d.rectangle([*P(l, seat_top - 0.46 * u), *P(r, seat_top - 0.20 * u)], fill=(86, 68, 120, 255) if sgn < 0 else (70, 54, 100, 255), outline=ink, width=lw)
        d.ellipse([*P((l + r) / 2 - 0.07 * u, seat_top - 0.40 * u), *P((l + r) / 2 + 0.07 * u, seat_top - 0.26 * u)], fill=(196, 152, 70, 255), outline=ink, width=max(1, lw // 2))
    lay = lay.resize((w, h), Image.Resampling.LANCZOS)
    la = np.asarray(lay).astype(np.float32)
    al = la[..., 3:4] / 255.0
    Y, X = np.mgrid[ya:yb, xa:xb].astype(np.float32)
    # painted, not flat: the wall stone's own grain and cracks in every surface, a broad fall of
    # light from the upper left, and a darker foot where the chair meets the dais
    st = R.sample(wall_m, X * 0.8 + 311.0, Y * 0.8 + 173.0).astype(np.float32).mean(axis=2)
    st = st / max(1.0, float(st.mean()))
    grain = (0.62 + 0.38 * st) * (0.92 + 0.20 * R.fbm(X, Y, px * 0.16, 733))
    fall = 1.10 - 0.22 * np.clip((X - (cx - 0.9 * u)) / (1.8 * u), 0.0, 1.0) - 0.20 * np.clip((Y - (base - 0.5 * u)) / (0.5 * u), 0.0, 1.0)
    lit = np.clip(0.55 + 0.60 * light[ya:yb, xa:xb], 0.75, 1.15)
    reg = img[ya:yb, xa:xb]
    reg[:] = reg * (1 - al) + np.clip(la[..., :3] * (grain * fall * lit * 1.12)[..., None], 0, 255) * al

def paint(plan, mats, cfg, built=False):
    t0 = time.time()
    post = cfg.get("posts")
    if post:
        # A free-standing block of wall too small for Act 1's wall rules would simply be removed
        # (a maze's 2x2 posts). Where the table names a `posts` character, such a block, if it is
        # a filled rectangle at least 2x2, becomes one standing pier instead.
        _, gone = R.prune_thin_walls(wall_rows(plan, cfg))
        gm = np.zeros((plan["height"], plan["width"]), bool)
        for (gy_, gx_) in gone:
            gm[gy_, gx_] = True
        prow = [list(r) for r in plan["rows"]]
        for sl in ndimage.find_objects(ndimage.label(gm)[0]):
            if gm[sl].all() and min(sl[0].stop - sl[0].start, sl[1].stop - sl[1].start) >= 2:
                for gy_ in range(sl[0].start, sl[0].stop):
                    for gx_ in range(sl[1].start, sl[1].stop):
                        prow[gy_][gx_] = post
        plan = dict(plan, rows=["".join(r) for r in prow])
    assets = norm_assets(plan)
    wrows = wall_rows(plan, cfg)
    known = set("#") | C.open_chars(plan["dungeonId"]) | set(cfg.get("rock", "")) | set(cfg.get("hazards", {})) | set(cfg.get("surfaces", {}))
    stray = set("".join(plan["rows"])) - known
    assert not stray, f"{plan['dungeonId']}: the dungeon table does not say how to paint {sorted(stray)}"
    f_assets = [a for a in assets if a["kind"] in POCKET]
    diag = built and bool(cfg.get("built_diag"))
    fld = built_field(wrows, diag) if built else R.floor_field(wrows, 1, f_assets)
    if diag:
        print(f"  built_diag: {fld.diag} wall step(s) cut to 45 degree runs")
    fw, prot, xx, yy = fld.fw, fld.prot, fld.xx, fld.yy
    px, W, H, Ww, Hw = fld.px, fld.W, fld.H, fld.Ww, fld.Hw
    cw, ch = fld.cw, fld.ch
    cxi = np.minimum((xx / px).astype(np.int32), cw - 1)
    cyi = np.minimum((yy / px).astype(np.int32), ch - 1)
    # Act 1's passes may REMOVE rock that is too thin to carry a face (a two-cell strip between a
    # room and the map edge, the far side of a prop pocket). On an authored plan that opens ground
    # the plan calls solid, right out to the picture's edge. Rock that touches no open cell at all
    # stays rock; the organic edge still lives in the cells that do touch one.
    deep = ~ndimage.binary_dilation(np.array([[c != "#" for c in r] for r in wrows], bool), np.ones((3, 3), bool))
    if deep.any() and not built:                                   # built: nothing was thinned, the grid is the wall
        dm = R.blur(deep.astype(np.float32)[cyi, cxi], px * 0.10)
        fw = np.minimum(fw, np.clip(1.0 - dm * 1.25, 0.0, 1.0)).astype(np.float32)
        del dm
    # A declared rock character (a cracked wall) is wall whatever its thickness: Act 1's neck
    # trimming opens a wall one cell thick, and here that would show the secret room.
    # The same holds for any wall cell that touches two areas the plan keeps apart (no open cell
    # joins them, not even corner to corner): losing it would join them.
    rk = set(cfg.get("rock", ""))
    thin = np.array([[c in rk for c in r] for r in plan["rows"]], bool)
    opn_ = np.array([[c in C.open_chars(plan["dungeonId"]) for c in r] for r in plan["rows"]], bool)
    pl_, pn_ = ndimage.label(opn_, np.ones((3, 3), bool))
    if pn_ > 1:
        hi = ndimage.maximum_filter(pl_, 3, mode="constant", cval=0)
        lo = ndimage.minimum_filter(np.where(pl_ > 0, pl_, pn_ + 1), 3, mode="constant", cval=pn_ + 1)
        thin |= np.array([[c == "#" for c in r] for r in wrows], bool) & (hi > 0) & (lo <= pn_) & (hi != lo)
    if cfg.get("keep_walls") and not built:
        # A maze (Haunted Forest, owner 7 Dec): every plan wall is part of the maze. Act 1's neck and
        # speck passes open short two-cell walls (a dead end's tip, the link from a post to the room
        # edge), which leaves a lone post standing, joins corridors into a plaza and, since the walk
        # mask follows, changes the maze. Any wall cell those passes opened is closed again here.
        # Measured on the pixels deeper than 0.4 cell inside the plan's wall (the organic edge itself
        # may wander that far), so a slit opened along the joint of two wall cells counts too.
        wc_ = np.array([[c == "#" for c in r] for r in wrows], bool)
        inner = ndimage.distance_transform_edt(wc_[cyi, cxi]) > 0.4 * px
        hit = inner & (fw >= 0.5)
        reopen = np.zeros_like(wc_)
        np.logical_or.at(reopen, (cyi[hit], cxi[hit]), True)
        reopen &= wc_
        if reopen.any():
            print(f"  keep_walls: {int(reopen.sum())} wall cell(s) the organic passes had opened are closed again")
        thin |= reopen
        del wc_, inner, hit, reopen
    if thin.any() and not built:                                   # built: walls are never trimmed, so never lost
        tm = R.blur(thin.astype(np.float32)[cyi, cxi], px * 0.16)
        fw = np.minimum(fw, np.clip(1.0 - tm * 1.8, 0.0, 1.0)).astype(np.float32)
        del tm
    if cfg.get("keep_walls") and not built:
        # A maze with 2-cell paths (owner 10 Dec: narrower forest paths) has no room for the organic
        # edge to wander: a clump bulging 0.6 cell in from each side closes the path (Mac render of
        # the 2-wide plan, 10 Dec: 5 paths shut, 3 chests cut off). So the edge may reach at most
        # KEEP_IN of a cell into an open plan cell; deeper than that the ground is always open.
        oc_ = np.array([[c != "#" for c in r] for r in wrows], bool)
        din = ndimage.distance_transform_edt(oc_[cyi, cxi])
        KEEP_IN = 0.18
        fw = np.maximum(fw, np.clip((din - KEEP_IN * px) / (0.06 * px), 0.0, 1.0)).astype(np.float32)
        del oc_, din
    # A route cell keeps standable ground she can walk on to. Where the organic wall edge has
    # swallowed one (measured as the exporter does: soles need 17/48 cell of clearance, and the
    # ground must continue out of the cell), a lane 0.9 cell wide is cut from the route cell
    # before it, through its middle, to the one after. Every other route cell is left alone.
    route = [tuple(c) for c in plan.get("route") or []]
    need, rr, wn = 0.37 * px, 0.45 * px, int(1.6 * px)
    for i_, (rx_, ry_) in enumerate(route):
        if not (0 <= rx_ < cw and 0 <= ry_ < ch) or wrows[ry_][rx_] == "#":
            continue
        cxp, cyp = (rx_ + 0.5) * px, (ry_ + 0.5) * px
        x0, x1 = max(0, int(cxp) - wn), min(W, int(cxp) + wn + 1)
        y0, y1 = max(0, int(cyp) - wn), min(H, int(cyp) + wn + 1)
        sub = fw[y0:y1, x0:x1]
        X_, Y_ = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
        box = (np.abs(X_ - cxp) < 0.5 * px) & (np.abs(Y_ - cyp) < 0.5 * px)
        st, _n = ndimage.label(ndimage.distance_transform_edt(sub >= 0.5) >= need)
        ids = np.unique(st[box]); ids = ids[ids > 0]
        if any((st[~box] == k).any() for k in ids):
            continue
        dd = np.full(sub.shape, 1e9, np.float32)
        for j_ in (i_ - 1, i_ + 1):
            if 0 <= j_ < len(route) and abs(route[j_][0] - rx_) + abs(route[j_][1] - ry_) == 1:
                ex, ey = (route[j_][0] + 0.5) * px, (route[j_][1] + 0.5) * px
                t = np.clip(((X_ - cxp) * (ex - cxp) + (Y_ - cyp) * (ey - cyp)) / (px * px), 0.0, 1.0)
                dd = np.minimum(dd, np.sqrt((X_ - cxp - t * (ex - cxp)) ** 2 + (Y_ - cyp - t * (ey - cyp)) ** 2))
        dd = np.minimum(dd, np.sqrt((X_ - cxp) ** 2 + (Y_ - cyp) ** 2))
        sub[...] = np.maximum(sub, np.clip(0.5 + (rr - dd) / (0.12 * px), 0.0, 1.0))
        rl, rn = ndimage.label(sub < 0.5)                         # crumbs the lane cut off: gone
        edge = set(np.unique(np.concatenate([rl[0], rl[-1], rl[:, 0], rl[:, -1]])).tolist())
        for k in range(1, rn + 1):
            if k not in edge and (rl == k).sum() < 0.25 * px * px:
                sub[rl == k] = 1.0
        print(f"  route cell ({rx_ - int(plan.get('_pad', 0))},{ry_ - int(plan.get('_pad', 0))}): the wall had swallowed it; a lane is cut through")
    a = np.clip((fw - 0.5) * 34.0 + 0.5, 0.0, 1.0)

    tgt = cfg["target"]
    # The Codex floors are drawn at full contrast (every ember lit, every grain black or white).
    # Underfoot that is noise: a child has to read WHERE THE FLOOR IS first, so the floor is
    # calmed towards its own mean (pilot 3 did the same for the tower flags) and the walls,
    # lava and crystal keep the sheet's full contrast.
    fm = mats["floor"].astype(np.float32)
    sg = float(cfg.get("floor_soft", 0.0))
    if sg > 0:
        fm = np.dstack([ndimage.gaussian_filter(fm[..., c], sg, mode="wrap") for c in range(3)])
    fmean = fm.reshape(-1, 3).mean(axis=0)[None, None, :]
    # What reads as "busy" underfoot is not grain but BLOBS: pebble-sized lumps of value and hue
    # (measured: Ember's floor has less fine contrast than Obsidian's calm one, and 2.6x its
    # colour spread). `floor_coarse` turns the pebble band down and leaves the grain alone.
    cc = cfg.get("floor_coarse")
    if cc is not None:
        lo = np.dstack([ndimage.gaussian_filter(fm[..., c], float(cfg.get("floor_split", 6.0)), mode="wrap") for c in range(3)])
        fm = fmean + float(cfg.get("floor_fine", 1.0)) * (fm - lo) + float(cc) * (lo - fmean)
        del lo
    sat = float(cfg.get("floor_sat", 1.0))                       # <1: pull stray hues (ember specks) toward the floor's own colour
    if sat < 1.0:
        lum = fm.mean(axis=2, keepdims=True) / max(1.0, float(fmean.mean()))
        fm = (fmean * lum) * (1.0 - sat) + fm * sat
    fm = np.clip(fmean + float(cfg.get("floor_calm", 0.55)) * (fm - fmean), 0, 255)
    floor_m = R.grade(fm, tgt["floor"])
    del fm
    wall_m = R.grade(R.temper(mats["wall"]), tgt["wall"])
    ftex, fcrack = R.sample_patched(floor_m, xx, yy, px, 91, patch=5.0)
    if built:                                                      # a seam only ever on a block joint
        calm = float(cfg.get("block_calm", BLOCK_CALM))
        tiles_ = {n: R.grade(mats[n], tgt["wall"]) for n in BUILT_TILES if n in mats}
        if "walltop" in tiles_:                                    # a painted top: its own joints, none drawn
            wtex = top_tile(tiles_["walltop"], xx, yy, px)
            slab_mul = np.ones((H, W), np.float32)
        else:
            si_, sj_, slab_mul = slab_layout(xx, yy, px)
            wtex = patched_blocks(wall_m, xx, yy, si_, sj_, 41, calm=calm, tone=0.16)
            del si_, sj_
        wcrack = np.zeros((H, W), np.float32)
        # the face band of a south-facing wall, laid in brick courses from the floor line up
        bface = built_face(a, px)
        fi = np.nonzero(bface)
        cyf = (yy[fi] / px).astype(np.int64)
        up_ = ((cyf + 1) * px - yy[fi]) / px
        if diag:                                                   # a 45 degree face: courses run along its own foot
            idx_ = np.arange(H, dtype=np.int32)[:, None]
            yf = np.minimum.accumulate(np.where(a >= 0.5, idx_, H)[::-1], axis=0)[::-1][fi]
            slant = np.abs(yf - (cyf + 1) * px) > 1.5              # the foot is not this cell row's own bottom edge
            up_ = np.where(slant, (yf - yy[fi]) / px, up_)
            cyf = np.where(slant, 0, cyf)                          # one bond along the whole run
            del idx_, yf, slant
        if "wallface" in tiles_:                                   # a painted face: its own courses, none drawn
            wtex[fi] = face_tile(tiles_["wallface"], xx[fi], up_, px)
            bmul = np.ones(len(fi[0]), np.float32)
        else:
            bi, bk, bmul = brick_layout(xx[fi], up_, px, cyf)
            wtex[fi] = patched_blocks(wall_m, xx[fi], yy[fi], bi, bk, 43, calm=calm, tone=0.26)
            del bi, bk
        del fi, cyf, up_
    else:
        wtex, wcrack = R.sample_patched(wall_m, xx, yy, px, 41, patch=4.0)
    # ── floor that is not the floor material: polished slabs in a zone, a dais, a carpet ─────
    smooth = None                                                  # where the floor is polished or woven: no pebbles, a sheen
    gloss = None
    thr = throne_layout(plan, cfg)
    zs = cfg.get("zone_surfaces") or {}
    zlist = [(z, zs[z["kind"]]) for z in plan.get("zones", []) if z.get("kind") in zs and "rect" in z]
    if zlist or thr:
        smooth = np.zeros((H, W), np.float32)
        gloss = np.zeros((H, W), np.float32)
        tiles = sheet_tiles(plan["dungeonId"])

        def lay(rect, tex_fn, g):
            xa, xb = max(0, int(round(rect[0] * px))), min(W, int(round(rect[2] * px)))
            ya, yb = max(0, int(round(rect[1] * px))), min(H, int(round(rect[3] * px)))
            if xa >= xb or ya >= yb:
                return
            tx = tex_fn(xb - xa, yb - ya, xa, ya)
            ftex[ya:yb, xa:xb] = tx
            fcrack[ya:yb, xa:xb] = 0.0
            smooth[ya:yb, xa:xb] = 1.0
            gloss[ya:yb, xa:xb] = g
        for z, spec in zlist:
            x0, y0, x1, y1 = z["rect"]
            lay((x0, y0, x1 + 1, y1 + 1), lambda w_, h_, xa, ya, spec=spec, z=z: slab_floor(
                tiles, w_, h_, float(spec.get("tile", 2.0)) * px, 17 + 31 * int(z.get("id", 0)), spec["target"], float(spec.get("calm", 0.6))), 1.0)
        if thr:
            ds = thr["dais"]                                          # the dais top, its lower tread (STEP wider all round) and both risers
            lay((ds[0] - STEP_D, ds[1], ds[2] + STEP_D, ds[3] + STEP_D + 2 * STEP_H),
                lambda w_, h_, xa, ya: slab_floor(tiles, w_, h_, 1.5 * px, 5, cfg.get("dais", (104, 96, 140)), 0.55), 0.7)

            def carpet(w_, h_, xa, ya):
                Y, X = np.mgrid[ya:ya + h_, xa:xa + w_].astype(np.float32)
                col = np.array(cfg.get("carpet", (96, 24, 40)), np.float32) * R.MACRO_COMP
                weave = 0.90 + 0.10 * np.sin(X * (2 * np.pi / (0.085 * px))) * np.sin(Y * (2 * np.pi / (0.085 * px))) \
                    + 0.16 * (R.fbm(X, Y, px * 0.9, 811) - 0.5) + 0.10 * (R.fbm(X, Y, px * 0.12, 813) - 0.5)
                tx = col[None, None, :] * weave[..., None]
                e = np.minimum(X - xa, xa + w_ - 1 - X) / px          # cells from a long edge
                band = np.clip(1.0 - np.abs(e - 0.24) / 0.055, 0.0, 1.0)
                line = np.clip(1.0 - np.abs(e - 0.42) / 0.02, 0.0, 1.0)
                gold = np.array((168, 132, 64), np.float32) * R.MACRO_COMP * (0.86 + 0.28 * R.fbm(X, Y, px * 0.2, 815))[..., None]
                k = np.maximum(band, 0.8 * line)[..., None]
                tx = tx * (1 - k) + gold * k
                hem = np.clip(1.0 - e / 0.07, 0.0, 1.0)[..., None]    # the selvedge: darker
                return np.clip(tx * (1.0 - 0.45 * hem), 0, 255)
            lay(thr["carpet"], carpet, 0.0)                         # from the hall's door, up the steps, to his feet
    img = ftex * a[..., None] + wtex * (1 - a[..., None])
    del ftex
    joint = fcrack * a + wcrack * (1.0 - a)
    del fcrack, wcrack
    img *= (1.0 - (0.04 + 0.56 * (1.0 - a)) * joint)[..., None]
    del joint

    if built:                                                      # blur of a straight edge = Phi(d / sigma); chessboard d keeps it square
        sdc = fld.sdc
        depth = _phi(sdc / 1.5)
        ao = np.clip(depth * 2.1, 0.0, 1.0)
        pool = 0.72 + 0.55 * _phi(sdc / 4.0)
    else:
        depth = R.blur(np.clip(fw, 0, 1), px * 1.5)
        ao = np.clip(np.maximum(depth * 2.1, prot * 0.95), 0.0, 1.0)
        pool = 0.72 + 0.55 * np.clip(R.blur(np.clip(fw, 0, 1), px * 4.0), 0, 1)
    lamp = 0.88 + 0.24 * R.fbm(xx, yy, px * 22.0, 5)
    if built:                                                      # the cel steps follow the walls alone, so they stay square;
        light = (0.42 + 0.58 * ao) * pool                          # the broad lamp falloff is laid over them afterwards
    else:
        light = (0.42 + 0.58 * ao) * pool * lamp
    del ao, pool, depth
    steps = 5.0
    q = np.floor(light * steps) / steps
    light = q + (light - q) * 0.25
    if built:
        light = light * lamp
    del lamp
    wlift = float(cfg.get("wall_light", 0.0))                     # >0: the wall's own falloff is lifted toward full light
    if wlift > 0:                                                  # (a pale wall that still reads by its brick, not by shade);
        near = np.clip((_phi(fld.sdc / 1.5) if built else R.blur(a, px * 1.5)) * 2.1, 0.0, 1.0)   # only the wall she sees:
        light = light + wlift * (1.0 - a) * near * np.clip(1.0 - light, 0.0, None)              # the rock behind stays dark
        del near
    img *= light[..., None]
    del q
    mean = img.reshape(-1, 3).mean(axis=0)
    img = np.clip(mean[None, None, :] + (img - mean[None, None, :]) * 1.22, 0, 255)

    face_h = max(2, int(px * R.FACE_H_CELLS))
    drop = max(2, int(px * 0.34))
    wall = 1.0 - a
    if built:
        face, top = built_walls(img, a, wall, fld, bface, bmul, slab_mul, drop, px,
                                face_dark=float(cfg.get("face_dark", 0.36)))
        del slab_mul, bface, bmul
    else:
        face = R.blur(np.clip(wall * R.shift(a, face_h), 0.0, 1.0), px * R.FACE_BLUR_CELLS)
        cast = R.blur(np.clip(a * R.shift(wall, -drop), 0.0, 1.0), px * 0.20)
        top = np.clip(wall - face, 0.0, 1.0)
        img *= (1.0 + 0.34 * top)[..., None]
        img *= (1.0 - 0.60 * face)[..., None]
        img *= (1.0 - 0.58 * cast)[..., None]
        del cast
    del face

    # rock tops near the walked space carry the sheet's accent (crystal growth): scenery, never floor
    ta = float(cfg.get("top_accent") or 0.0)
    if ta > 0:
        near = np.clip((_phi(fld.sdc / 1.3) if built else R.blur(a, px * 1.3)) * 3.0, 0.0, 1.0)
        acc = np.clip((R.fbm(xx, yy, px * 1.5, 131) - 0.58) / 0.07, 0.0, 1.0) * top * near * ta
        atex, _ = R.sample_patched(mats["accent"].astype(np.float32), xx, yy, px, 137, patch=3.0)
        img = img * (1 - acc[..., None]) + atex * (0.62 * light[..., None] + 0.30) * acc[..., None]
        del near, acc, atex

    rub = R.grade(mats["rubble"], tuple(int(v * 0.42) for v in tgt["floor"]))
    rtex, _ = R.sample_patched(rub, xx, yy, px, 63, patch=3.5)
    if not built:                                                  # rubble at a cave wall's foot; a built wall has a clean foot
        inner = np.clip((0.555 - fw) / 0.015, 0.0, 1.0)
        outer = np.clip((fw - 0.50) / 0.02, 0.0, 1.0)
        band = inner * outer
        del inner, outer
        band *= np.clip(0.45 + 0.55 * R.fbm(xx, yy, px * 1.1, 23), 0, 1)
        img = img * (1 - band[..., None]) + rtex * band[..., None]
        del band

    edge = np.clip(1.0 - np.clip(fw - 0.5, 0.0, None) / 0.075, 0.0, 1.0) * a \
        + np.clip(1.0 - np.clip(0.5 - fw, 0.0, None) / 0.030, 0.0, 1.0) * (1.0 - a) * 0.55
    edge *= 0.85 if built else np.clip(0.55 + 0.45 * R.fbm(xx, yy, px * 0.9, 31), 0, 1)
    img *= (1.0 - float(cfg.get("edge_dark", 0.42)) * edge)[..., None]
    del edge

    spec = np.clip((R.fbm(xx, yy, px * 0.17, 67) - 0.64) * 3.4, 0.0, 1.0)
    spec *= np.clip((R.fbm(xx, yy, px * 1.9, 68) - 0.36) * 2.2, 0.0, 1.0)
    spec = spec * a * 0.60
    if smooth is not None:
        spec *= 1.0 - smooth
    img = img * (1 - spec[..., None]) + rtex * spec[..., None]
    del spec

    # Rock nobody can reach or see into goes dark and quiet: it frames the cave (as in the pilot
    # the owner saw) and it is most of the picture's area, so it is also most of the file.
    deepk = np.clip((0.05 - (_phi(fld.sdc / 2.0) if built else R.blur(a, px * 2.0))) / 0.05, 0.0, 1.0) * 0.90
    flat = np.array(tgt["wall"], np.float32) * float(cfg.get("deep_tone", 0.30))
    img = img * (1 - deepk[..., None]) + flat[None, None, :] * deepk[..., None]
    del deepk

    # ── a polished floor answers the light: long soft reflections, brightest away from the walls ─
    if gloss is not None and gloss.any():
        ys_, xs_ = np.nonzero(gloss.max(axis=1) > 0)[0], np.nonzero(gloss.max(axis=0) > 0)[0]
        ya, yb, xa, xb = int(ys_.min()), int(ys_.max()) + 1, int(xs_.min()), int(xs_.max()) + 1
        X, Y = xx[ya:yb, xa:xb], yy[ya:yb, xa:xb]
        sh1 = np.clip((R.fbm(X * 0.55 + Y * 0.45, Y * 1.5 - X * 0.25, px * 1.5, 89) - 0.56) / 0.16, 0.0, 1.0)
        sh2 = np.clip((R.fbm(X * 0.3, Y * 2.4, px * 2.4, 93) - 0.50) / 0.30, 0.0, 1.0)
        g = gloss[ya:yb, xa:xb] * a[ya:yb, xa:xb] * np.clip(light[ya:yb, xa:xb] * 1.25 - 0.25, 0.0, 1.0)
        img[ya:yb, xa:xb] += (g * (sh1 * 26.0 + sh2 * 9.0))[..., None] * np.array([0.80, 0.84, 1.0], np.float32)[None, None, :]
        del sh1, sh2, g, X, Y
    if thr:                                                         # the dais stands two steps proud of the hall
        dx0, dy0, dx1, dy1 = (v * px for v in thr["dais"])
        sd_, sh_ = STEP_D * px, STEP_H * px
        xa, xb = max(0, int(dx0 - sd_ - 0.3 * px)), min(W, int(dx1 + sd_ + 0.3 * px))
        ya, yb = max(0, int(dy0)), min(H, int(dy1 + sd_ + 2 * sh_ + 0.4 * px))
        X, Y = xx[ya:yb, xa:xb], yy[ya:yb, xa:xb]
        reg = img[ya:yb, xa:xb]
        fa = a[ya:yb, xa:xb]
        # (left, right, the top edge of its riser): the dais itself, then the lower tread
        for (l_, r_, e_) in ((dx0, dx1, dy1), (dx0 - sd_, dx1 + sd_, dy1 + sh_ + sd_)):
            ins = (X >= l_) & (X <= r_)
            riser = ins & (Y > e_) & (Y <= e_ + sh_)
            reg *= (1.0 - 0.58 * riser * fa)[..., None]
            arris = ins & (np.abs(Y - e_) <= 0.035 * px)
            reg *= (1.0 + 0.70 * arris * fa)[..., None]
            ft = np.clip(1.0 - (Y - (e_ + sh_)) / (0.16 * px), 0.0, 1.0) * (ins & (Y > e_ + sh_))
            reg *= (1.0 - 0.26 * ft * fa)[..., None]               # the riser's shadow on what lies below
            for sx_, sg_ in ((l_, -1.0), (r_, 1.0)):                # the side edges
                sd = (X - sx_) * sg_
                rows_ = (Y >= dy0) & (Y <= e_)
                reg *= (1.0 - 0.42 * (rows_ & (sd > 0) & (sd <= 0.045 * px)) * fa)[..., None]
                reg *= (1.0 + 0.30 * (rows_ & (sd <= 0) & (sd > -0.024 * px)) * fa)[..., None]
        np.clip(reg, 0, 255, out=reg)
        del X, Y, reg, fa

    # ── terrain beyond rock and floor ─────────────────────────────────────────────────────────
    block = np.zeros((H, W), np.float32)             # painted blockers, for the walk mask

    def hzf(chars, seed, **kw):                      # a hazard's edge field: organic, or the cell grid
        cells = hazard_cells(plan, chars, wrows)
        if built:                                    # built_diag: the hazard's own teeth go (it only shrinks)
            return grid_ramp(cells, W, H, px, HZ_SLOPE, (diag_teeth(cells), True) if diag else None)
        return organic(cells, cyi, cxi, xx, yy, px, seed, **kw)
    kinds = {}
    for chr_, kind in cfg.get("hazards", {}).items():
        kinds.setdefault(kind, set()).add(chr_)
    present = set("".join(plan["rows"]))

    if "chasm" in kinds and (kinds["chasm"] & present):
        hz = hzf(kinds["chasm"], 211, amp=float(cfg.get("chasm_amp", 0.40)))
        ca = np.clip((hz - 0.5) * 34.0 + 0.5, 0.0, 1.0) * a
        vfill = void_fill(cfg, mats, xx, yy, px)
        cliff = int(px * float(cfg.get("cliff", 1.30)))
        idx = np.arange(H, dtype=np.int32)[:, None]
        last = np.maximum.accumulate(np.where(ca < 0.5, idx, -1).astype(np.int32), axis=0)
        d = (idx - last).astype(np.float32)
        s = np.where(last >= 0, np.clip(1.0 - d / cliff, 0.0, 1.0), 0.0).astype(np.float32)
        del last
        if built:                                                  # a cut ledge: the deck's side in laid courses, lip straight
            cl = np.zeros((H, W, 3), np.float32)
            on = np.nonzero((s > 0) & (ca > 0))
            X_, Y_, d_ = xx[on], yy[on], d[on]
            if "wallface" in tiles_:
                tx = face_tile(tiles_["wallface"], X_, -d_ / px, px)
                bi = bk = None; mul = np.ones(len(X_), np.float32)
            else:
                bi, bk, mul = brick_layout(X_, -d_ / px, px, 0)
                tx = patched_blocks(wall_m, X_, Y_, bi, bk, 219, calm=calm, tone=0.26)
            s_ = s[on]
            lip = np.clip(1.0 - d_ / (0.05 * px), 0.0, 1.0)               # the deck's lit arris
            cl[on] = np.clip(tx * (float(cfg.get("cliff_gain", 1.55)) * mul * (0.34 + 0.66 * s_) * (1.0 + 0.45 * lip))[:, None], 0, 255)
            k = (np.clip(s * 2.2, 0.0, 1.0) ** 1.2)[..., None]        # solid face, then a level fall into the void
            del on, X_, Y_, d_, bi, bk, mul, tx, s_, lip
            strata = None
        else:
            strata = 0.80 + 0.40 * R.fbm(xx * 0.35, yy * 2.2, px * 0.9, 217)
            cl = np.clip(wtex * (float(cfg.get("cliff_gain", 1.55)) * strata * (0.30 + 0.70 * s))[..., None], 0, 255)
            k = (s ** 1.4)[..., None]
        del d
        chasm = vfill + (cl - vfill) * k
        img = img * (1 - ca[..., None]) + np.clip(chasm, 0, 255) * ca[..., None]
        del cl, chasm, strata, k, s, vfill
        ring = np.clip(R.blur(ca, px * 0.10) * 2.2, 0.0, 1.0) * (1.0 - ca) * a      # the lit lip
        img *= (1.0 + 0.24 * ring)[..., None]
        ec = np.clip(1.0 - np.abs(hz - 0.5) / 0.035, 0.0, 1.0) * a
        img *= (1.0 - 0.50 * ec)[..., None]
        block = np.maximum(block, ca)
        del ring, ec, hz, ca

    if "lava" in kinds and (kinds["lava"] & present):
        hz = hzf(kinds["lava"], 223, amp=0.38)
        la = np.clip((hz - 0.5) * 34.0 + 0.5, 0.0, 1.0) * a
        ltex, _ = R.sample_patched(mats["accent"].astype(np.float32), xx, yy, px, 73, patch=3.0)
        flow = 0.86 + 0.34 * R.fbm(xx, yy, px * 1.7, 75)
        lava = np.clip(ltex * (flow * 1.08)[..., None], 0, 255)
        lava += (np.clip((hz - 0.80) / 0.20, 0.0, 1.0))[..., None] * np.array([34.0, 26.0, 6.0], np.float32)
        crust = np.clip((0.64 - hz) / 0.11, 0.0, 1.0) * np.clip(0.35 + 0.9 * R.fbm(xx, yy, px * 0.5, 79), 0, 1)
        lava = lava * (1 - 0.80 * crust[..., None]) + rtex * 0.50 * (0.80 * crust[..., None])
        img = img * (1 - la[..., None]) + np.clip(lava, 0, 255) * la[..., None]
        del ltex, flow, lava, crust
        g = np.clip(R.blur(la, px * 0.85) * 1.7, 0.0, 1.0) * (1.0 - la)
        img += g[..., None] * np.array(cfg.get("glow", (255, 120, 36)), np.float32)[None, None, :] * 0.36
        block = np.maximum(block, la)
        del g, hz, la

    if "water" in kinds and (kinds["water"] & present):            # still, deep, cold: a blocker, not a glow
        hz = hzf(kinds["water"], 227, amp=0.30)
        wa = np.clip((hz - 0.5) * 34.0 + 0.5, 0.0, 1.0) * a
        wt, _ = R.sample_patched(mats["accent"].astype(np.float32), xx, yy, px, 83, patch=6.0)
        tint = np.array(cfg.get("water_tint", (0.30, 0.46, 0.66)), np.float32)
        rip = 0.86 + 0.28 * R.fbm(xx * 0.6, yy * 1.4, px * 0.8, 85)
        water = wt * tint[None, None, :] * rip[..., None]
        deep = np.clip((hz - 0.62) / 0.30, 0.0, 1.0)
        water *= (1.0 - 0.38 * deep)[..., None]
        img = img * (1 - wa[..., None]) + np.clip(water, 0, 255) * wa[..., None]
        ec = np.clip(1.0 - np.abs(hz - 0.5) / 0.04, 0.0, 1.0) * a
        img *= (1.0 + 0.30 * ec)[..., None]                       # a pale rime where water meets the bank
        block = np.maximum(block, wa)
        del hz, wa, wt, rip, water, deep, ec
    del rtex

    # ── walkable surfaces that are not the floor material: ice she slides or walks on ─────────
    for chr_, spec in cfg.get("surfaces", {}).items():
        if chr_ not in present:
            continue
        hz = hzf({chr_}, 229, amp=0.30)
        sa = np.clip((hz - 0.5) * 34.0 + 0.5, 0.0, 1.0) * a
        st, _ = R.sample_patched(mats[spec.get("tex", "accent")].astype(np.float32), xx, yy, px, 87, patch=7.0)
        smean = st.reshape(-1, 3).mean(axis=0)[None, None, :]
        st = smean + (st - smean) * float(spec.get("calm", 0.6))
        st = st * (np.array(spec.get("target", smean[0, 0]), np.float32) / np.maximum(smean[0, 0], 1.0))[None, None, :]
        surf = st * np.clip(0.50 + 0.62 * light, 0.72, 1.12)[..., None]
        sheen = np.clip((R.fbm(xx * 0.45 + yy * 0.45, yy * 1.6 - xx * 0.2, px * 1.3, 89) - 0.60) / 0.14, 0.0, 1.0)
        surf += sheen[..., None] * float(spec.get("sheen", 22.0))
        img = img * (1 - sa[..., None]) + np.clip(surf, 0, 255) * sa[..., None]
        ec = np.clip(1.0 - np.abs(hz - 0.5) / 0.035, 0.0, 1.0) * a
        img *= (1.0 - float(spec.get("rim", 0.26)) * ec)[..., None]
        del hz, sa, st, surf, sheen, ec

    paint_plates(img, plan, cfg, a, px)

    # ── rails: part of the floor picture (and of the trestle over a chasm), never of the mask ──
    rl = draw_rails(plan, cfg, px, W, H)
    if rl is not None:
        ra = rl[..., 3] / 255.0
        sh_ = R.blur(R.shift(ra, -max(1, int(px * 0.05))), px * 0.05)
        img *= (1.0 - 0.38 * np.clip(sh_ - ra, 0.0, 1.0))[..., None]
        lit = np.clip(0.50 + 0.60 * light, 0.70, 1.10)
        img = img * (1 - ra[..., None]) + rl[..., :3] * lit[..., None] * ra[..., None]
        del rl, ra, sh_, lit

    # ── mouths: the corridor leaves the picture into daylight ─────────────────────────────────
    for m in assets:
        if m["kind"] != "mouth":
            continue
        cells, run, (dx, dy) = C.mouth_cells(plan, m)
        z = np.zeros((ch, cw), bool)
        for x, y in cells + run:
            z[y, x] = True
        soft = R.blur(z.astype(np.float32)[cyi, cxi], px * 0.55)
        reach = 2.6 * px
        pad = float(plan.get("_pad", 0)) * px                     # the picture's real edge inside a padded render
        xs_, ys_ = [c[0] for c in cells + run], [c[1] for c in cells + run]
        # where the light comes from: the far end of the run (the map edge, or the back of a bay)
        if dy > 0:
            end = (max(ys_) + 1) * px; end -= pad if end >= H - 1 else 0.0; t = (yy - (end - reach)) / reach
        elif dy < 0:
            end = min(ys_) * px; end += pad if end <= 0 else 0.0; t = (end + reach - yy) / reach
        elif dx > 0:
            end = (max(xs_) + 1) * px; end -= pad if end >= W - 1 else 0.0; t = (xx - (end - reach)) / reach
        else:
            end = min(xs_) * px; end += pad if end <= 0 else 0.0; t = (end + reach - xx) / reach
        L = np.clip(t, 0.0, 1.0) ** 1.3 * np.clip(soft * 1.6, 0.0, 1.0) * (0.25 + 0.75 * a)
        img = img * (1.0 + 0.7 * L[..., None]) + (L ** 1.5)[..., None] * np.array([235.0, 226.0, 198.0], np.float32) * 0.80
        del soft, t, L

    # ── pillars: standing columns, painted whole here; the part above the base cell is ALSO cut
    #    into the over layer so the runtime can draw it in front of a hero standing behind it ───
    over_a = None
    pillars = []
    stand = [(x, y, "pillar") for y, r in enumerate(plan["rows"]) for x, c in enumerate(r) if c in kinds.get("pillar", ())] \
        + [(x, y, "boulder") for y, r in enumerate(plan["rows"]) for x, c in enumerate(r) if c in kinds.get("boulder", ())]
    if stand:
        over_a = np.zeros((H, W), np.float32)
        # a filled rectangle of such cells (a 2x2 pillar, a 2x2 stop crystal) is ONE object
        blocks = []
        for style in ("pillar", "boulder"):
            cm = np.array([[c in kinds.get(style, ()) for c in r] for r in plan["rows"]], bool)
            lab_, n_ = ndimage.label(cm)
            for sl in ndimage.find_objects(lab_):
                hh_, ww_ = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
                if hh_ * ww_ > 1 and cm[sl].all():
                    blocks.append((sl[1].start, sl[0].start, sl[1].stop - 1, sl[0].stop - 1, style))
        taken = {(x, y) for (ax, ay, bx_, by_, _) in blocks for x in range(ax, bx_ + 1) for y in range(ay, by_ + 1)}
        stand = [t for t in stand if (t[0], t[1]) not in taken]
        for (ax, ay, bx_, by_, style) in sorted(blocks, key=lambda b: b[1]):
            wc, hc = bx_ - ax + 1, by_ - ay + 1
            cut = int(ay * px)
            if style == "boulder":                                   # one big frosted rock filling the block
                bx, by = (ax + wc / 2.0) * px, (ay + hc / 2.0 + 0.12) * px
                rx, ry, hg = 0.49 * wc * px, 0.40 * hc * px, 0.26 * hc * px
                x0, x1 = max(0, int(bx - rx * 1.6)), min(W, int(bx + rx * 1.6) + 1)
                y0, y1 = max(0, int(by - hg - ry - 0.2 * px)), min(H, int(by + ry * 1.6) + 1)
                X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
                reg = img[y0:y1, x0:x1]
                tex = R.sample(wall_m, X + 137.0 + ax * 53.0, Y + 59.0 + ay * 29.0)
                body = paint_rock(reg, X, Y, bx, by, rx, ry, hg, tex, px, 311 + ax * 7 + ay * 3,
                                  frost=float(cfg.get("boulder_frost", 0.0)), tint=float(cfg.get("boulder_tint", 1.0)))
                img[y0:y1, x0:x1] = reg
                foot = ("ellipse", bx / px, by / px, 0.47 * wc, 0.38 * hc)
            else:                                                    # a square stone pier: lit top, darker south face
                ins, hg = 0.07 * px, 1.15 * px
                fx0, fx1, fy0, fy1 = ax * px + ins, (bx_ + 1) * px - ins, ay * px + ins, (by_ + 1) * px - ins
                x0, x1 = max(0, int(fx0 - 0.3 * px)), min(W, int(fx1 + 0.8 * px) + 1)
                y0, y1 = max(0, int(fy0 - hg - 0.2 * px)), min(H, int(fy1 + 0.5 * px) + 1)
                X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
                wob = 0.0 if built else (R.fbm(X, Y, px * 0.45, 301) - 0.5) * 0.10 * px
                inx = (X + wob >= fx0) & (X + wob <= fx1)
                topf = inx & (Y + wob >= fy0 - hg) & (Y + wob <= fy1 - hg)
                front = inx & (Y > fy1 - hg) & (Y + wob <= fy1)
                body = topf | front
                reg = img[y0:y1, x0:x1]
                shx = np.clip((fx1 + 0.55 * px - X) / (0.55 * px), 0.0, 1.0) * (X > fx0 + 0.2 * px) * (Y > fy0 - 0.2 * px) * (Y < fy1 + 0.30 * px)
                shy = np.clip((fy1 + 0.30 * px - Y) / (0.30 * px), 0.0, 1.0)
                reg *= (1.0 - 0.50 * np.clip(shx * shy, 0.0, 1.0) * (~body))[..., None]
                tex = R.sample(wall_m, X + 137.0, Y + 59.0).astype(np.float32)
                uu = (X - fx0) / max(1.0, fx1 - fx0)
                lf = np.floor(np.clip(1.05 - 0.45 * uu, 0.3, 1.2) * 5.0) / 5.0 + 0.08
                col = np.where(topf[..., None], tex * 2.35 + 10.0, tex * (lf * 1.45)[..., None])
                col = np.clip(col, 0, 255)
                er = ndimage.binary_erosion(body, iterations=max(2, int(px * 0.035)))
                col[body & ~er] *= 0.30
                edge = topf & ~ndimage.binary_erosion(topf, iterations=max(2, int(px * 0.03)))
                col[edge & er] *= 0.62                               # the top's own rim, where it meets the face
                reg[body] = col[body]
                img[y0:y1, x0:x1] = reg
                foot = ("rect", ax + 0.05, ay + 0.05, bx_ + 0.95, by_ + 0.95)
            ov = over_a[y0:y1, x0:x1]
            ov[body & (Y < cut)] = 1.0
            pillars.append({"x": ax, "y": ay, "box": [x0, y0, x1, min(y1, cut)] if y0 < cut else None, "over": y0 < cut,
                            "by_cells": ay + hc / 2.0, "foot": foot})
        for (cx_, cy_, style) in sorted(stand, key=lambda p: p[1]):
            bx, by = (cx_ + 0.5) * px, (cy_ + 0.60) * px
            if style == "boulder":
                hh = ((cx_ * 31 + cy_ * 17) % 7) / 6.0                       # each rock its own size
                rx, ry, hg = (0.43 + 0.04 * hh) * px, 0.27 * px, (0.58 + 0.16 * hh) * px
                x0, x1 = max(0, int(bx - rx * 1.9)), min(W, int(bx + rx * 1.9) + 1)
                y0, y1 = max(0, int(by - hg - ry - 0.2 * px)), min(H, int(by + ry * 2.2) + 1)
                X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
                reg = img[y0:y1, x0:x1]
                tex = R.sample(wall_m, X + 137.0 + cx_ * 53.0, Y + 59.0 + cy_ * 29.0)
                body = paint_rock(reg, X, Y, bx, by, rx, ry, hg, tex, px, 311 + cx_ * 7 + cy_ * 3,
                                  frost=float(cfg.get("boulder_frost", 0.0)), tint=float(cfg.get("boulder_tint", 1.0)))
                img[y0:y1, x0:x1] = reg
                cut = int(cy_ * px)
                ov = over_a[y0:y1, x0:x1]
                ov[body & (Y < cut)] = 1.0
                if y0 < cut:
                    pillars.append({"x": cx_, "y": cy_, "box": [x0, y0, x1, min(y1, cut)], "by": by, "over": True})
                else:
                    pillars.append({"x": cx_, "y": cy_, "box": None, "by": by, "over": False})
                continue
            rx, ry, hg = 0.46 * px, 0.27 * px, 1.55 * px
            x0, x1 = max(0, int(bx - rx * 1.9)), min(W, int(bx + rx * 1.9) + 1)
            y0, y1 = max(0, int(by - hg - ry - 6)), min(H, int(by + ry * 2.2) + 1)
            X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
            wob = 0.0 if built else (R.fbm(X, Y, px * 0.45, 301) - 0.5) * 0.20 * px
            u = (X + wob - bx) / rx
            ins = np.abs(u) <= 1.0
            cur = np.sqrt(np.clip(1.0 - u * u, 0.0, 1.0))
            body = ins & (Y >= by - hg - ry * cur) & (Y <= by + ry * cur)
            cap = ((u * u) + ((Y - (by - hg)) / ry) ** 2) <= 1.0
            sh = (((X - (bx + 0.22 * px)) / (rx * 1.35)) ** 2 + ((Y - (by + 0.10 * px)) / (ry * 1.25)) ** 2)
            shade = np.clip(1.15 - sh, 0.0, 1.0) * 0.62 * (~body)
            reg = img[y0:y1, x0:x1]
            reg *= (1.0 - shade)[..., None]
            tex = R.sample(wall_m, X * 1.0 + 137.0, Y * 1.0 + 59.0).astype(np.float32)
            l = np.clip(1.25 - 0.80 * (u * 0.5 + 0.5), 0.30, 1.4) * (0.72 + 0.28 * np.clip((by - Y) / hg, 0, 1))
            l = np.floor(l * 5.0) / 5.0 + 0.08
            l = np.where(cap, 1.75, l) * 1.9
            col = np.clip(tex * l[..., None] + np.where(cap, 16.0, 0.0)[..., None], 0, 255)
            er = ndimage.binary_erosion(body, iterations=max(2, int(px * 0.035)))
            col[body & ~er] *= 0.30
            reg[body] = col[body]
            img[y0:y1, x0:x1] = reg
            cut = int(cy_ * px)                                  # top of the base cell, master px
            ov = over_a[y0:y1, x0:x1]
            ov[body & (Y < cut)] = 1.0
            pillars.append({"x": cx_, "y": cy_, "box": [x0, y0, x1, min(y1, cut)], "by": by, "over": True})

    solid_rects = []                                               # painted furniture nobody can stand in (cells)
    if thr:
        paint_throne(img, thr, px, light, wall_m)
        solid_rects.append(thr["chair"])
    master = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert("RGBA")
    # contact shadows of the live props
    for it in assets:
        if it["kind"] not in SHADOW:
            continue
        rw, yo = SHADOW[it["kind"]]
        sw, shh = int(px * rw * 2), max(3, int(px * rw * 0.62))
        bl = max(1.0, sw * 0.10); pad = int(np.ceil(bl * 3))
        shd = Image.new("RGBA", (sw + 2 * pad, shh + 2 * pad), (0, 0, 0, 0))
        ImageDraw.Draw(shd).ellipse([pad, pad, pad + sw - 1, pad + shh - 1], fill=(0, 0, 0, 120))
        shd = shd.filter(ImageFilter.GaussianBlur(bl))
        master.alpha_composite(shd, (max(0, int((it["x"] + 0.5) * px - sw / 2 - pad)),
                                     max(0, int((it["y"] + yo) * px - shh / 2 - pad))))
    # stairs are scenery that never changes: Act 1's own sprites, seated and cut by the rock top
    stairs = [s for s in assets if s["kind"] in ("stairsUp", "stairsDown")]
    if stairs:
        R.paste_props(master, stairs, px)
        alpha = np.clip(top, 0.0, 1.0)
        for s_ in stairs:
            xa, xb = int(s_["x"] * px), int((s_["x"] + 1) * px)
            ya, yb = int(s_["y"] * px), int((s_["y"] + 1) * px)
            alpha[max(0, ya):min(H, yb), max(0, xa):min(W, xb)] = 0.0
        occl = np.dstack([np.clip(img, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])
        master.alpha_composite(Image.fromarray(occl, "RGBA"))
        del occl, alpha
    del img

    out = master.convert("RGB").resize((Ww, Hw), Image.Resampling.LANCZOS)

    # ── the walk mask: the same fields, area-reduced then thresholded (as R.walkable_mask) ─────
    def small(f):
        return np.asarray(Image.fromarray(f, "F").resize((Ww, Hw), Image.Resampling.BOX))
    walk = (small(fw) >= 0.5) & (small(block) < 0.5)
    walk = walk.copy()
    if diag and fld.teeth is not None:
        # A runtime pixel straddling a 45 degree line reads the floor ramp and the hazard cut a hair
        # apart, leaving 1 px crumbs of "walkable" in the sky along a cut tower wall. Crumbs smaller
        # than half a cell that touch a cut line go (nothing that small is standable anyway).
        near = ndimage.binary_dilation(diag_px(fld.teeth, Ww, Hw, C.CELL), iterations=2)
        cl_, cn_ = ndimage.label(walk, np.ones((3, 3), bool))
        if cn_:
            sz = ndimage.sum_labels(np.ones_like(cl_), cl_, np.arange(1, cn_ + 1))
            hit = np.zeros(cn_ + 1, bool)
            hit[np.unique(cl_[near & walk])] = True
            hit[0] = False
            drop_ = hit & np.concatenate([[False], sz < 0.5 * C.CELL * C.CELL])
            walk &= ~drop_[cl_]
        del near, cl_
    for (rx0, ry0, rx1, ry1) in solid_rects:
        walk[max(0, int(ry0 * C.CELL)):int(np.ceil(ry1 * C.CELL)), max(0, int(rx0 * C.CELL)):int(np.ceil(rx1 * C.CELL))] = False
    for p in pillars:                                             # the base a hero cannot stand in
        ft = p.get("foot") or ("ellipse", p["x"] + 0.5, p["y"] + 0.60, 0.44, 0.27)
        if ft[0] == "rect":
            walk[max(0, int(ft[2] * C.CELL)):int(np.ceil(ft[4] * C.CELL)), max(0, int(ft[1] * C.CELL)):int(np.ceil(ft[3] * C.CELL))] = False
            continue
        bx, by, rxc, ryc = ft[1] * C.CELL, ft[2] * C.CELL, ft[3] * C.CELL, ft[4] * C.CELL
        ya, yb, xa, xb = max(0, int(by - ryc) - 2), min(Hw, int(by + ryc) + 3), max(0, int(bx - rxc) - 2), min(Ww, int(bx + rxc) + 3)
        yw, xw = np.mgrid[ya:yb, xa:xb]
        walk[ya:yb, xa:xb] &= ~((((xw - bx) / rxc) ** 2 + ((yw - by) / ryc) ** 2) <= 1.0)

    # ── sealed second mouths: the picture shows the mouth open; this is the rock fall the engine
    #    draws over it until the boss is beaten (floor.seal + <floor>-seal.webp) ───────────────
    seal_img, seals = None, []
    sm = [m for m in assets if m["kind"] == "mouth" and m.get("sealedUntil")]
    if sm:
        base = np.asarray(out).astype(np.float32)
        K = float(R.LATTICE_SCALE)
        tiles = []
        for m in sm:
            cells, run, (dx, dy) = C.mouth_cells(plan, m)
            allc = cells + run
            x0 = max(0, min(c[0] for c in allc) * C.CELL - 30); x1 = min(Ww, (max(c[0] for c in allc) + 1) * C.CELL + 30)
            y0 = max(0, min(c[1] for c in allc) * C.CELL - 40); y1 = min(Hw, (max(c[1] for c in allc) + 1) * C.CELL + 30)
            Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32)
            reg = base[y0:y1, x0:x1].copy()
            # the passage beyond the fall goes dark: rock, not daylight. Only where the picture
            # is open ground (plus a few px of its rim), so the plug's rock meets the wall's own.
            cm = np.zeros((y1 - y0, x1 - x0), bool)
            for (cx_, cy_) in run:
                cm[max(0, cy_ * C.CELL - y0 - 30):max(0, (cy_ + 1) * C.CELL - y0 + 30), max(0, cx_ * C.CELL - x0 - 30):max(0, (cx_ + 1) * C.CELL - x0 + 30)] = True
            opn = ndimage.binary_dilation(walk[y0:y1, x0:x1], iterations=7) & cm
            veil = np.clip(ndimage.gaussian_filter(opn.astype(np.float32), 2.5) * 1.5, 0.0, 1.0)
            rock = R.sample(wall_m, X * K + 211.0, Y * K + 97.0).astype(np.float32) * 0.42
            reg = reg * (1 - veil[..., None]) + rock * veil[..., None]
            alpha = veil.copy()
            # the fall itself: boulders heaped across the mouth cells and the first cell beyond
            heap = []
            for (cx_, cy_) in cells:
                for step in (0.0, 0.55, 1.0):
                    for j in range(2):
                        h1 = ((cx_ * 37 + cy_ * 91 + int(step * 10) * 13 + j * 57) % 17) / 16.0
                        h2 = ((cx_ * 53 + cy_ * 29 + int(step * 10) * 7 + j * 31) % 13) / 12.0
                        qx = (cx_ + 0.5 + dx * (step - 0.1) + (abs(dy)) * (h1 - 0.5) * 0.9) * C.CELL
                        qy = (cy_ + 0.62 + dy * (step - 0.1) + (abs(dx)) * (h1 - 0.5) * 0.9) * C.CELL
                        heap.append((qy, qx, 0.30 + 0.16 * h2, 0.34 + 0.30 * h1))
            for i, (qy, qx, rr, hh) in enumerate(sorted(heap)):
                tex = R.sample(wall_m, X * K + 37.0 * i, Y * K + 71.0 * i)
                body = paint_rock(reg, X, Y, qx, qy, rr * C.CELL, 0.24 * C.CELL, hh * C.CELL, tex, float(C.CELL), 401 + i)
                alpha = np.maximum(alpha, body.astype(np.float32))
                alpha = np.maximum(alpha, np.clip(1.15 - (((X - (qx + 0.20 * C.CELL)) / (rr * C.CELL * 1.30)) ** 2
                                                          + ((Y - (qy + 0.10 * C.CELL)) / (0.24 * C.CELL * 1.30)) ** 2), 0.0, 1.0) * 0.58)
            tiles.append((x0, y0, np.dstack([np.clip(reg, 0, 255), alpha * 255.0]).astype(np.uint8)))
        tw = sum(t[2].shape[1] for t in tiles) + len(tiles) - 1; th = max(t[2].shape[0] for t in tiles)
        seal_img = Image.new("RGBA", (tw, th), (0, 0, 0, 0)); sx = 0
        for (x0, y0, t) in tiles:
            seal_img.paste(Image.fromarray(t, "RGBA"), (sx, 0))
            seals.append({"x": int(x0), "y": int(y0), "w": int(t.shape[1]), "h": int(t.shape[0]), "sx": sx, "sy": 0})
            sx += t.shape[1] + 1

    over = None
    entries = []
    ovp = [p for p in pillars if p.get("over")]
    if over_a is not None and ovp:
        oa = np.clip(small(over_a), 0, 1)
        rgba = np.dstack([np.asarray(out), (oa * 255).astype(np.uint8)])
        k = Ww / W
        boxes = []
        for p in ovp:
            x0, y0, x1, y1 = p["box"]
            b = [int(np.floor(x0 * k)), int(np.floor(y0 * k)), int(np.ceil(x1 * k)), int(np.ceil(y1 * k))]
            al = rgba[b[1]:b[3], b[0]:b[2], 3] > 0                 # trim to what is really there
            ys, xs = np.nonzero(al)
            if len(ys):
                b = [b[0] + int(xs.min()), b[1] + int(ys.min()), b[0] + int(xs.max()) + 1, b[1] + int(ys.max()) + 1]
            boxes.append(b)
        # shelf-pack into rows no wider than ATLAS_W (a phone's texture limit is 4096)
        sx = sy = rowh = tw = 0; pos = []
        for b in boxes:
            w_, h_ = b[2] - b[0], b[3] - b[1]
            if sx + w_ > ATLAS_W and sx > 0:
                sx = 0; sy += rowh + 1; rowh = 0
            pos.append((sx, sy)); sx += w_ + 1; rowh = max(rowh, h_); tw = max(tw, sx)
        over = Image.new("RGBA", (tw, sy + rowh), (0, 0, 0, 0))
        for p, b, (sx, sy) in zip(ovp, boxes, pos):
            crop = Image.fromarray(rgba[b[1]:b[3], b[0]:b[2]], "RGBA")
            over.paste(crop, (sx, sy))
            entries.append({"x": b[0], "y": b[1], "w": b[2] - b[0], "h": b[3] - b[1], "sx": sx, "sy": sy,
                            "by": int(round(p.get("by_cells", p["y"] + 0.60) * C.CELL)), "cell": [p["x"], p["y"]]})
    info = {"floor": f"{plan['dungeonId']}-f{plan['floor']}", "size": [Ww, Hw], "cells": [cw, ch],
            "over": entries, "seal": seals, "seconds": round(time.time() - t0),
            "peakMB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)}
    return out, Image.fromarray((walk * 255).astype(np.uint8)).convert("1"), over, info, seal_img


def save_webp(im, path, q, cap_mb=CAP_MB):
    """q~85, stepping down only if a floor would break the per-floor cap."""
    while True:
        im.save(path, "WEBP", quality=q, method=6)
        mb = os.path.getsize(path) / 1e6
        if mb <= cap_mb or q <= 40:
            return q, mb
        q -= 5


PAD = 2


def needs_pad(plan):
    """A plan whose walkable ground comes within a cell of the map edge has a border wall one
    cell thick. Act 1's wall rules call that too thin to carry a face and remove it, and the
    floor then runs off the picture. Such a floor is painted with PAD extra cells of rock all
    round (so the border wall is a real wall) and the extra is cut off again."""
    opn = C.open_chars(plan["dungeonId"])
    rows, W, H = plan["rows"], plan["width"], plan["height"]
    mouth = set()
    for m in plan["assets"]:
        if m["kind"] == "mouth":
            cells, run, _ = C.mouth_cells(plan, m)
            mouth |= set(cells) | set(run)
    for y in range(H):
        for x in range(W):
            if min(x, y, W - 1 - x, H - 1 - y) <= 1 and rows[y][x] in opn and (x, y) not in mouth:
                return PAD
    return 0


def pad_plan(plan, n):
    p = dict(plan)
    W = plan["width"]
    p["rows"] = ["#" * (W + 2 * n)] * n + ["#" * n + r + "#" * n for r in plan["rows"]] + ["#" * (W + 2 * n)] * n
    p["width"], p["height"], p["_pad"] = W + 2 * n, plan["height"] + 2 * n, n
    p["assets"] = [dict(a, x=a["x"] + n, y=a["y"] + n) for a in plan["assets"]]
    p["zones"] = [dict(z, rect=[z["rect"][0] + n, z["rect"][1] + n, z["rect"][2] + n, z["rect"][3] + n]) if "rect" in z else z
                  for z in plan.get("zones", [])]
    p["route"] = [[c[0] + n, c[1] + n] for c in plan.get("route") or []]
    return p


def unpad(img, walk, over, info, seal, n):
    k = n * C.CELL
    W, H = img.size
    img = img.crop((k, k, W - k, H - k)); walk = walk.crop((k, k, W - k, H - k))
    info["size"] = [W - 2 * k, H - 2 * k]; info["cells"] = [info["cells"][0] - 2 * n, info["cells"][1] - 2 * n]
    for e in info["over"]:
        e["x"] -= k; e["y"] -= k; e["by"] -= k; e["cell"] = [e["cell"][0] - n, e["cell"][1] - n]
    for e in info["seal"]:
        e["x"] -= k; e["y"] -= k
    info["pad"] = n
    return img, walk, over, info, seal


def crop_plan(plan, box):
    x0, y0, x1, y1 = box
    p = dict(plan)
    p["rows"] = [r[x0:x1] for r in plan["rows"][y0:y1]]
    p["width"], p["height"] = x1 - x0, y1 - y0
    p["assets"] = [dict(a, x=a["x"] - x0, y=a["y"] - y0) for a in plan["assets"]
                   if x0 <= a["x"] < x1 and y0 <= a["y"] < y1 and a["kind"] != "mouth"]
    p["zones"] = [dict(z, rect=[z["rect"][0] - x0, z["rect"][1] - y0, z["rect"][2] - x0, z["rect"][3] - y0])
                  for z in plan.get("zones", []) if "rect" in z]
    p["route"] = [[c[0] - x0, c[1] - y0] for c in plan.get("route") or [] if x0 <= c[0] < x1 and y0 <= c[1] < y1]
    return p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("floors", nargs="+")
    ap.add_argument("--crop")
    ap.add_argument("--out", default=C.ART)
    ap.add_argument("--q", type=int, default=85)
    ap.add_argument("--skip-existing", action="store_true")
    ap.add_argument("--style", choices=("auto", "organic", "built"), default="auto",
                    help="auto: d2common.style_of(dungeon) (the BUILT set); organic/built: force one")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    for fid in a.floors:
        did = fid.rsplit("-f", 1)[0]
        cfg = C.DUNGEONS[did]
        dst = os.path.join(a.out, f"{fid}-material.webp")
        if a.skip_existing and os.path.exists(dst) and os.path.exists(os.path.join(a.out, f"{fid}.art.json")):
            continue
        plan = C.load_plan(fid)
        if a.crop:
            plan = crop_plan(plan, [int(v) for v in a.crop.split(",")])
        mats = R.load_materials(os.path.join(C.MATROOT, did))
        for n in BUILT_TILES:                                      # optional painted tiles (built mode only)
            tp = os.path.join(C.MATROOT, did, f"mat-{n}.png")
            if os.path.exists(tp):
                mats[n] = np.asarray(Image.open(tp).convert("RGB"))
        pad = 0 if a.crop else needs_pad(plan)
        style = C.style_of(did) if a.style == "auto" else a.style
        img, walk, over, info, seal = paint(pad_plan(plan, pad) if pad else plan, mats, cfg, built=style == "built")
        if style == "built":
            info["style"] = "built"
        if pad:
            img, walk, over, info, seal = unpad(img, walk, over, info, seal, pad)
        q, mb = save_webp(img, dst, a.q)
        walk.save(os.path.join(a.out, f"{fid}-walk.png"), optimize=True)
        info.update(quality=q, materialMB=round(mb, 3),
                    walkKB=round(os.path.getsize(os.path.join(a.out, f"{fid}-walk.png")) / 1e3, 1),
                    planSha=__import__("hashlib").sha256(open(C.plan_path(fid), "rb").read()).hexdigest()[:16],
                    crop=a.crop)
        op = os.path.join(a.out, f"{fid}-over.webp")
        if over is not None:
            over.save(op, "WEBP", lossless=True, method=6)
            info["overKB"] = round(os.path.getsize(op) / 1e3, 1)
        elif os.path.exists(op):
            os.remove(op)
        sp = os.path.join(a.out, f"{fid}-seal.webp")
        if seal is not None:
            seal.save(sp, "WEBP", lossless=True, method=6)
            info["sealKB"] = round(os.path.getsize(sp) / 1e3, 1)
        elif os.path.exists(sp):
            os.remove(sp)
        json.dump(info, open(os.path.join(a.out, f"{fid}.art.json"), "w"), indent=1)
        print(f"{fid} {plan['width']}x{plan['height']} {style} -> {img.size} q{q} {mb:.2f} MB "
              f"in {info['seconds']}s, peak {info['peakMB']} MB", flush=True)


if __name__ == "__main__":
    main()
