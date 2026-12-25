#!/usr/bin/env python3
"""Turn an accepted Codex painting of a portal isle or its village into game files.

    python3 scripts/acts/install_isles.py isle    frostfallPeaks   <painting.png> [--fix fix.png] [--out DIR]
    python3 scripts/acts/install_isles.py village frostfallVillage <painting.png> [--fix fix.png] [--out DIR]

Guides and map facts: design/codex-jobs/isles/guides/ (tools/make_guides.py). --out writes a preview tree instead of public/.
`--fix` is an optional RGBA picture at the painting's size: opaque GREEN (0,255,0) forces walkable, opaque RED blocks.

WALK MASK, TRACED FROM THE PAINTING (never rectangles). Open ground is learned from the painting itself: the colours
under the road and the guide's open ground are the "walkable" samples, the colours under the guide's sea, massifs and
tree clumps the "solid" samples. Every pixel of the painting goes to the nearer class (k nearest in Lab-like space
over colour plus local contrast), the result is cleaned at 3 px, and so the edge follows the painted foot of each rock,
trunk, wall and shoreline. The guide only seeds the classes; it never draws an edge. Then: the road is asserted
walkable and connected portal -> village -> dungeon (hard failure otherwise), the sea is blocked, and a QA sheet
(<id>-walk-qa.jpg: painting with blocked ground tinted red) is written for the reviewer.

ISLE    -> public/acts-hifi/isles/<isle>-plate.webp (1920x1920, 48 px per cell, q90), <isle>-walk.png (1 bit, 1920x1920),
           <isle>-mini.png (160x160 map tile) and an entry in public/acts-hifi/isles/isles.json.
VILLAGE -> public/act1-hifi/town/<village>-screen.png (1200x1200 = 40 cells x 30 art px), -walkable.json (polygons traced
           from the mask, Douglas-Peucker 1.5 px), -town.json (people, shop, save and gate from the guide json, exit to the
           isle's village cell), and the id added to public/acts-hifi/towns.json.
Afterwards: python3 scripts/build_acts_hifi_manifest.py; python3 scripts/acts/write_gate_manifest.py (then --check).
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PKG = os.path.join(ROOT, 'design/codex-jobs/isles')
ISLE_OF = {'frostfallVillage': 'frostfallPeaks', 'stormreachVillage': 'stormreachIsles', 'sunkenTempleVillage': 'sunkenTempleIsle', 'twilightVillage': 'twilightRealm'}
NPC_OF = {'frostfallVillage': ('frostSage', 'frostwatch', 'frostElder'), 'stormreachVillage': ('skyKeeper', 'ironkeep', 'soldier'),
          'sunkenTempleVillage': ('templeScholar', 'oasisHaven', 'archaeologist'), 'twilightVillage': ('shadowWatcher', 'hauntedVillage', 'hauntedElder')}

# English names for town.html's "Talk to ..." prompt (it reads `name`, then the id); Japanese comes from nameKey in the bundle's table.
NAME_OF = {'healer': 'Healer', 'shopkeeper': 'Shopkeeper', 'frostSage': 'Frost Sage', 'skyKeeper': 'Sky Keeper', 'templeScholar': 'Temple Scholar', 'shadowWatcher': 'Shadow Watcher'}

def feats(im):
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    lum = a @ np.array([.299, .587, .114], np.float32)
    con = ndi.gaussian_filter(np.abs(lum - ndi.gaussian_filter(lum, 2)), 3)          # local contrast: rock and foliage are busy, ground is calm
    sm = np.stack([ndi.gaussian_filter(a[..., i], 1.2) for i in range(3)], -1)
    return np.concatenate([sm, 2.0 * con[..., None]], -1)

def classify(im, walk_seed, solid_seed, fix=None):
    f = feats(im); h, w = f.shape[:2]; rng = np.random.default_rng(7)
    def sample(m, n=6000):
        ys, xs = np.nonzero(m); i = rng.choice(len(ys), min(n, len(ys)), replace=False); return f[ys[i], xs[i]]
    A, B = sample(walk_seed), sample(solid_seed)
    tree = cKDTree(np.concatenate([A, B])); lab = np.concatenate([np.ones(len(A)), np.zeros(len(B))])
    _, idx = tree.query(f.reshape(-1, 4), k=5, workers=-1)
    walk = (lab[idx].mean(1) > 0.5).reshape(h, w)
    walk = ndi.binary_opening(ndi.binary_closing(walk, iterations=2), iterations=3)   # 3 px clean-up, edges stay on the paint
    if fix is not None:
        fa = np.asarray(fix.convert('RGBA').resize((w, h), Image.NEAREST)); op = fa[..., 3] > 127
        walk[op & (fa[..., 1] > 200) & (fa[..., 0] < 80)] = True; walk[op & (fa[..., 0] > 200) & (fa[..., 1] < 80)] = False
    return walk

def qa(im, walk, path):
    a = np.asarray(im.convert('RGB')).astype(np.float32); a[~walk] = a[~walk] * 0.55 + np.array([255, 40, 40]) * 0.45
    Image.fromarray(a.astype(np.uint8)).save(path, quality=85)

def sharpen(im): return im.filter(ImageFilter.UnsharpMask(radius=0.9, percent=130, threshold=2))   # the owner's locked setting (build 75)

BUNDLE = {'portal': [20, 38], 'village': [10, 20], 'dungeon': [25, 10]}   # the generator's cells (Mp in the bundle): every isle the same
VILLAGE_OF = {v: k for k, v in ISLE_OF.items()}
DUNGEON_OF = {'frostfallPeaks': 'frostfallCavern', 'stormreachIsles': 'stormreachSpire', 'sunkenTempleIsle': 'sunkenTempleDungeon', 'twilightRealm': 'twilightDungeon'}

def load_marks(name, path):
    p = path or os.path.join(PKG, 'marks', name + '.json')
    return json.load(open(p)) if os.path.exists(p) else None

def shifted(im, dx, dy):
    """The painting moved by whole pixels so that its road runs down the middle of the game's cells; the edge is mirrored sea."""
    a = np.asarray(im); h, w = a.shape[:2]
    return Image.fromarray(np.pad(a, ((max(dy, 0), max(-dy, 0)), (max(dx, 0), max(-dx, 0)), (0, 0)), mode='reflect')[max(-dy, 0):max(-dy, 0) + h, max(-dx, 0):max(-dx, 0) + w])

def patched(im, patches):
    """Small repairs of a painting with its own paint: each [x0,y0,x1,y1,dx,dy] (px of the unshifted 1920 px plate) lays that
    piece of the painting dx,dy further on, its rim feathered over 8 px."""
    for x0, y0, x1, y1, dx, dy in patches:
        m = np.zeros((y1 - y0, x1 - x0), np.float32); m[4:-4, 4:-4] = 255
        im.paste(im.crop((x0, y0, x1, y1)), (x0 + dx, y0 + dy), Image.fromarray(ndi.gaussian_filter(m, 2).astype(np.uint8)))
    return im

def faded(im, px):
    """The open cloud or sea runs out into ONE colour over the last px of the plate, the colour the runtime lays past the
    edge (isles.json `sea`): no cut line where the painting ends, also where land runs off it. Returns the picture and #rrggbb."""
    a = np.asarray(im).astype(np.float32); h, w = a.shape[:2]
    rim = np.concatenate([a[:px].reshape(-1, 3), a[:, :px].reshape(-1, 3), a[:, -px:].reshape(-1, 3)]); col = np.round(np.median(rim, 0))
    yy, xx = np.mgrid[0:h, 0:w]; d = np.clip(np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)) / px, 0, 1); t = (d * d * (3 - 2 * d))[..., None]
    return Image.fromarray(np.round(a * t + col * (1 - t)).astype(np.uint8)), '#%02x%02x%02x' % tuple(int(v) for v in col)

def soles(walk, n):
    """A cell is open when at least half of the strip under her feet is ground: the runtime's own rule (acts-runtime.js isleLoad)."""
    u = walk.shape[0] // n; k = u / 48.0; out = np.zeros((n, n), bool)
    for y in range(n):
        for x in range(n):
            y0, y1, x0, x1 = int(y * u + 48 * k), int(y * u + 56 * k), int(x * u + 16 * k), int(x * u + 36 * k)
            if y0 >= walk.shape[0]: continue
            out[y, x] = walk[y0:y1, x0:x1].mean() >= 0.5
    return out

def road_cells(work, cells, M, n):
    """THE ROAD, FOUND FROM THE PAINT. Road colour = the paint under her feet at the marks' road seeds; every cell gets the
    share of road colour under her feet; the road is the cheapest walk portal -> village -> dungeon over open cells, a cell
    off the paving costing eight cells of paving. Returns the cells in walking order and the share of them that are paved."""
    import heapq
    a = np.stack([ndi.gaussian_filter(np.asarray(work.convert('RGB')).astype(np.float32)[..., i], 1.0) for i in range(3)], -1); u = a.shape[0] // n
    foot = lambda c: a[int(c[1] * u + u * 0.80):int(c[1] * u + u * 1.15), int(c[0] * u + u * 0.3):int(c[0] * u + u * 0.7)].reshape(-1, 3)
    seeds = np.concatenate([foot(c) for c in M['roadSeeds']]); tree = cKDTree(seeds[::3])
    d, _ = tree.query(a.reshape(-1, 3), k=1, workers=-1); roadpx = (d < 14).reshape(a.shape[:2])
    roadpx = ndi.binary_opening(roadpx, iterations=2)
    share = np.zeros((n, n))
    for y in range(n):
        for x in range(n): share[y, x] = roadpx[int(y * u + u * 0.80):int(y * u + u * 1.15), int(x * u + u * 0.25):int(x * u + u * 0.75)].mean() if y < n - 1 else 0
    def path(a0, b0):
        dist = {tuple(a0): 0.0}; prev = {}; pq = [(0.0, tuple(a0))]
        while pq:
            dd, c = heapq.heappop(pq)
            if c == tuple(b0): break
            if dd > dist[c]: continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (c[0] + dx, c[1] + dy)
                if not (0 <= q[0] < n and 0 <= q[1] < n) or not cells[q[1], q[0]]: continue
                nd = dd + 1 + 8 * (1 - min(1.0, share[q[1], q[0]] / 0.6))
                if nd < dist.get(q, 1e18): dist[q] = nd; prev[q] = c; heapq.heappush(pq, (nd, q))
        if tuple(b0) not in dist: return None
        out = [tuple(b0)]
        while out[-1] != tuple(a0): out.append(prev[out[-1]])
        return out[::-1]
    if M.get('roadCorners'):                                                           # sand and paving of one colour: the road's corners by eye, straight between them, and every cell of it must be open
        road = []
        for (x0, y0), (x1, y1) in zip(M['roadCorners'], M['roadCorners'][1:]):
            k = max(abs(x1 - x0), abs(y1 - y0)); [road.append(c) for c in ([x0 + (x1 - x0) * i // k, y0 + (y1 - y0) * i // k] for i in range(k + 1)) if c not in road]
        shut = [c for c in road if not cells[c[1], c[0]]]
        if shut: print('road cells that are not open:', shut); return None, 0.0, roadpx
        return road, float(np.mean([share[y, x] >= 0.3 for x, y in road])), roadpx
    A = M['arrive']; p1 = path(A['portal'], A['village']); p2 = path(A['village'], A['dungeon'])
    if not p1 or not p2: return None, 0.0, roadpx
    if M.get('roadLine'):                                                               # the road's corner cells by eye (paving and grass too alike in colour for the search): straight runs, every cell must be open
        L = M['roadLine']; p1 = [tuple(L[0])]; p2 = []
        for a0, b0 in zip(L, L[1:]):
            dx, dy = int(np.sign(b0[0] - a0[0])), int(np.sign(b0[1] - a0[1]))
            while p1[-1] != tuple(b0): p1.append((p1[-1][0] + dx, p1[-1][1] + dy))
        shut = [c for c in p1 if not cells[c[1], c[0]]]
        if shut: print('roadLine cells that are not open ground:', shut); return None, 0.0, roadpx
    road = []; [road.append(list(c)) for c in p1 + p2 if list(c) not in road]
    paved = float(np.mean([share[y, x] >= 0.3 for x, y in road]))
    return road, paved, roadpx

def isle(isle_id, src, fix, out, marks=None):
    g = json.load(open(os.path.join(PKG, 'guides', isle_id + '-guide.json'))); n = g['cells']; W = n * 48
    im = Image.open(src).convert('RGB'); M = load_marks(isle_id, marks)
    if im.size[0] != im.size[1]: sys.exit('painting must be square, got %s' % (im.size,))
    d = os.path.join(out, 'acts-hifi/isles'); os.makedirs(d, exist_ok=True)
    if M:                                                                              # THE PAINTING'S OWN POSITIONS (marks/<isle>.json, by eye)
        full = im.resize((W, W), Image.LANCZOS); sx, sy = M.get('shiftPx', [0, 0])
        full = patched(full, M.get('patches', []))
        if sx or sy: full = shifted(full, sx, sy)
        if M.get('fadePx'): full, sea = faded(full, M['fadePx'])
        work = full.resize((960, 960), Image.LANCZOS); im = full
        def rects(key):
            m = np.zeros((960, 960), bool)
            for x0, y0, x1, y1 in M.get(key, []): m[y0 * 24 + 3:(y1 + 1) * 24 - 3, x0 * 24 + 3:(x1 + 1) * 24 - 3] = True
            return m
        walk_seed = rects('openRects')
        for x, y in M.get('roadSeeds', []): walk_seed[int(y * 24 + 19):int(y * 24 + 28), x * 24 + 7:x * 24 + 17] = True
        walk = classify(work, walk_seed, rects('solidRects'), Image.open(fix) if fix else None)
        for P in M.get('blockPolys', []):                                              # the foot of a painted object (tree, boulder, hut), traced by eye in px of the shifted 1920 px plate
            from PIL import ImageDraw
            m = Image.new('1', (960, 960)); ImageDraw.Draw(m).polygon([(x / 2, y / 2) for x, y in P], fill=1); walk &= ~np.asarray(m)
        for x, y in M.get('open', []) + list(M['arrive'].values()): walk[y * 24 + 20:y * 24 + 30, x * 24 + 5:x * 24 + 19] = True      # her feet's strip in that cell, and a little round it
        for x, y in M.get('block', []): walk[y * 24 + 20:y * 24 + 30, x * 24 + 5:x * 24 + 19] = False
        for x0, y0, x1, y1 in M.get('blockRects', []): walk[y0 * 24:(y1 + 1) * 24 + 8, x0 * 24:(x1 + 1) * 24] = False   # a plateau top that reads as ground
        for x0, y0, x1, y1 in M.get('blockPx', []): walk[y0 // 2:(y1 + 1) // 2, x0 // 2:(x1 + 1) // 2] = False    # one painted object, in px of the shifted 1920 px plate: stone standing on ground of its own colour
        A = M['arrive']; c0 = soles(walk, n); lab, _ = ndi.label(c0)
        ids = {k: int(lab[A[k][1], A[k][0]]) for k in ('portal', 'village', 'dungeon')}
        road, paved, roadpx = road_cells(work, c0, M, n) if len(set(ids.values())) == 1 and 0 not in ids.values() else (None, 0.0, None)
        if not road or paved < 0.8:
            qa(work, walk, os.path.join(out, isle_id + '-walk-qa-FAILED.jpg'))
            sys.exit('FAIL %s: arrival cells in ground pieces %s, road %s, paved share %.2f (need 0.80). Fix the marks (open/block/roadSeeds) or pass --fix.' % (isle_id, ids, 'found' if road else 'NOT found', paved))
        keep = np.kron(lab == ids['portal'], np.ones((24, 24), bool))                  # ground that no open cell reaches is not ground
        pl, _ = ndi.label(walk); walk &= np.isin(pl, np.unique(pl[keep & walk]))
        c1 = soles(walk, n); lab, _ = ndi.label(c1)                                     # nor is an open cell she cannot walk to a cell at a time (a pocket behind trees): a rescued save must never land there
        for y, x in zip(*np.nonzero(c1 & (lab != lab[A['portal'][1], A['portal'][0]]))): walk[y * 24 + 24:y * 24 + 28, x * 24 + 8:x * 24 + 18] = False
        marks_out = {'portal': M['portal'], 'village': M['village'], 'dungeon': M['dungeon'], 'arrive': A, 'bundle': BUNDLE, 'road': road,
                     'villageMap': VILLAGE_OF[isle_id], 'dungeonMap': DUNGEON_OF[isle_id], 'shiftPx': [sx, sy], 'marks': 2}
        if M.get('fadePx'): marks_out['sea'] = sea
        note = 'marks: portal %s village %s dungeon %s, road %d cells from the paint (%.0f%% paved)' % (M['portal'], M['village'], M['dungeon'], len(road), 100 * paved)
        qa_marks(work, walk, road, M, os.path.join(d, isle_id + '-walk-qa.jpg'))
    else:                                                                              # no marks: the painting is trusted to sit on the layout guide
        work = im.resize((960, 960), Image.LANCZOS)                                    # classify at 24 px per cell
        guide = np.asarray(Image.open(os.path.join(PKG, 'guides', isle_id + '-guide.png')).convert('RGB').resize((960, 960), Image.NEAREST)).astype(int)
        def near(col, tol=40): return (np.abs(guide - np.array(col)).sum(-1) < tol)
        road = np.zeros((n, n), bool)
        for x, y in g['roadCells']: road[y, x] = True
        roadpx = np.kron(road, np.ones((24, 24), bool))
        walk_seed = ndi.binary_erosion(near((226, 232, 222)), iterations=10) | ndi.binary_erosion(roadpx, iterations=4)
        solid_seed = ndi.binary_erosion(near((40, 96, 170)) | near((88, 88, 96)) | near((36, 104, 56)), iterations=10)
        walk = classify(work, walk_seed, solid_seed, Image.open(fix) if fix else None)
        land = np.asarray(Image.open(os.path.join(PKG, 'guides', isle_id + '-land.png')).resize((960, 960), Image.NEAREST)) > 127
        built = ndi.binary_dilation(near((214, 60, 52)) | near((140, 60, 190)), iterations=2) & ~ndi.binary_dilation(roadpx, iterations=2)
        walk &= ~built                                                                  # the village and the entrance are buildings: only their road cell is ground
        walk &= ndi.binary_dilation(land, iterations=36)                               # the open sea is never ground (1.5 cells of slack for the painted coast)
        lab, _ = ndi.label(walk); px = lambda c: (int(c[1] * 24 + 12), int(c[0] * 24 + 12))
        ids = {k: lab[px(g[k])] for k in ('portal', 'village', 'dungeon')}
        road_ok = float(walk[ndi.binary_erosion(roadpx, iterations=5)].mean())
        if road_ok < 0.97 or len(set(ids.values())) != 1 or 0 in ids.values():
            qa(work, walk, os.path.join(out, isle_id + '-walk-qa-FAILED.jpg'))
            sys.exit('FAIL %s: road walkable %.3f (need 0.97), components %s. The painting put something on the road or broke it: repaint, or pass --fix.' % (isle_id, road_ok, ids))
        walk = lab == ids['portal']                                                     # one connected ground: no stranded pockets
        marks_out = {'portal': g['portal'], 'village': g['village'], 'dungeon': g['dungeon']}
        note = 'no marks file: the bundle\'s cells, road %.3f walkable' % road_ok
        qa(work, walk, os.path.join(d, isle_id + '-walk-qa.jpg'))
    plate = sharpen(im.resize((W, W), Image.LANCZOS)); plate.save(os.path.join(d, isle_id + '-plate.webp'), quality=90, method=6)
    Image.fromarray(walk).resize((W, W), Image.NEAREST).convert('1').save(os.path.join(d, isle_id + '-walk.png'), optimize=True)
    im.resize((160, 160), Image.LANCZOS).save(os.path.join(d, isle_id + '-mini.png'))
    idx = os.path.join(d, 'isles.json'); J = json.load(open(idx)) if os.path.exists(idx) else {'schema': 'qok-isles-v1', 'cellPx': 48, 'isles': {}}
    e = {'plate': isle_id + '-plate.webp', 'walk': isle_id + '-walk.png', 'mini': isle_id + '-mini.png', 'cells': n, 'walkShare': round(float(walk.mean()), 4)}
    e.update(marks_out); J['isles'][isle_id] = e
    import re
    open(idx, 'w').write(re.sub(r'\[\s+(-?\d+),\s+(-?\d+)\s+\]', r'[\1, \2]', json.dumps(J, indent=1)) + '\n')
    print('OK isle %s: %s, ground %.1f%% of the map' % (isle_id, note, 100 * walk.mean()))

def qa_marks(work, walk, road, M, path):
    """Review sheet at 2x: blocked ground red, the cell grid, the road cells (yellow dots at her feet), the three places and arrivals."""
    from PIL import ImageDraw
    a = np.asarray(work.convert('RGB')).astype(np.float32); a[~walk] = a[~walk] * 0.55 + np.array([255, 40, 40]) * 0.45
    im = Image.fromarray(a.astype(np.uint8)).resize((1920, 1920), Image.NEAREST); dr = ImageDraw.Draw(im)
    for i in range(41): dr.line((i * 48, 0, i * 48, 1920), fill=(0, 0, 0)); dr.line((0, i * 48, 1920, i * 48), fill=(0, 0, 0))
    for y, x in np.argwhere(soles(walk, 40)): dr.rectangle((x * 48 + 14, y * 48 + 48, x * 48 + 34, y * 48 + 53), fill=(0, 255, 0))     # the cells she can stand on: green bar at her soles
    for x, y in road: dr.ellipse((x * 48 + 18, y * 48 + 44, x * 48 + 30, y * 48 + 56), fill=(255, 230, 0), outline=(0, 0, 0))
    for k, col in (('portal', (0, 200, 255)), ('village', (255, 120, 0)), ('dungeon', (200, 0, 255))):
        x, y = M[k]; dr.rectangle((x * 48 + 2, y * 48 + 2, x * 48 + 46, y * 48 + 46), outline=col, width=4)
        x, y = M['arrive'][k]; dr.ellipse((x * 48 + 12, y * 48 + 36, x * 48 + 36, y * 48 + 60), outline=col, width=4)
    im.save(path, quality=82)

def rdp(P, eps):
    if len(P) < 3: return P
    a, b = P[0], P[-1]; ab = b - a; L = np.hypot(*ab) or 1.0
    dist = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / L; i = int(dist.argmax())
    if dist[i] <= eps: return np.array([a, b])
    return np.concatenate([rdp(P[:i + 1], eps)[:-1], rdp(P[i:], eps)])

def polygons(mask, scale, eps=1.5):
    """Boundary loops of a ONE-component mask along its pixel cracks: [[outer, hole, hole, ...]] in mask px * scale."""
    m = np.pad(mask, 1); nxt = {}
    ys, xs = np.nonzero(m)
    for y, x in zip(ys.tolist(), xs.tolist()):                 # directed edges with the ground on the right-hand side (clockwise outer, y down)
        if not m[y - 1, x]: nxt.setdefault((x, y), []).append((x + 1, y))
        if not m[y, x + 1]: nxt.setdefault((x + 1, y), []).append((x + 1, y + 1))
        if not m[y + 1, x]: nxt.setdefault((x + 1, y + 1), []).append((x, y + 1))
        if not m[y, x - 1]: nxt.setdefault((x, y + 1), []).append((x, y))
    loops = []
    while nxt:
        start = next(iter(nxt)); cur = start; prev = None; loop = [start]
        while True:
            outs = nxt[cur]
            if len(outs) == 1 or prev is None: n = outs.pop(0)
            else:                                              # a pinch point: turn right first, so diagonal pixels stay separate loops
                dx, dy = cur[0] - prev[0], cur[1] - prev[1]; pref = [(cur[0] - dy, cur[1] + dx), (cur[0] + dx, cur[1] + dy), (cur[0] + dy, cur[1] - dx)]
                n = next(q for q in pref if q in outs); outs.remove(n)
            if not outs: del nxt[cur]
            prev, cur = cur, n
            if cur == start: break
            loop.append(cur)
        loops.append(np.array(loop, float) - 1.0)
    def area(r): return 0.5 * float(np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]))
    def simp(r):
        h = len(r) // 2; return np.concatenate([rdp(r[:h + 1], eps)[:-1], rdp(np.concatenate([r[h:], r[:1]]), eps)[:-1]])
    outer = max(loops, key=lambda r: abs(area(r))); rings = [outer] + [r for r in loops if r is not outer and abs(area(r)) >= 12]
    return [[[{'x': round(float(x) * scale, 1), 'y': round(float(y) * scale, 1)} for x, y in simp(r)] for r in rings]]

def village(vil, src, fix, out, marks=None):
    g = json.load(open(os.path.join(PKG, 'guides', vil + '-guide.json'))); n, art, wpc = g['cells'], g['artPxPerCell'], g['worldPxPerCell']
    A, Wd = n * art, n * wpc; im = Image.open(src).convert('RGB').resize((A, A), Image.LANCZOS)   # 1254 -> 1200: a slight downscale, no upscaling
    M = load_marks(vil, marks) or {}; g.update({k: M[k] for k in ('startCell', 'savePoint', 'shopSpot', 'healer', 'villager', 'shopkeeper', 'exitCell') if k in M})
    crystal = M.get('saveCrystal'); base = None
    if crystal:                                                                                  # a save crystal the painting did not paint: the game's own prop, set into the picture
        sp = Image.open(os.path.join(ROOT, crystal['sprite'])).convert('RGBA'); sp = sp.crop(sp.getbbox())
        hh = int(round(crystal['heightCells'] * art)); ww = int(round(sp.size[0] * hh / sp.size[1])); sp = sp.resize((ww, hh), Image.LANCZOS)
        bx, by = crystal['baseCell']; im = im.convert('RGBA'); im.alpha_composite(sp, (int(round(bx * art - ww / 2)), int(round(by * art - hh)))); im = im.convert('RGB')
        base = (bx, by, ww / art / 2 * 0.8)
    work = im.resize((Wd, Wd), Image.LANCZOS)                                                    # classify at world px (16 per cell)
    guide = np.asarray(Image.open(os.path.join(PKG, 'guides', vil + '-guide.png')).convert('RGB').resize((Wd, Wd), Image.NEAREST)).astype(int)
    lane = np.abs(guide - 214).sum(-1) < 30
    def rects(key):                                                                              # marks, in cells (fractions allowed): what is plainly ground and plainly not, when the painter left the guide's lanes
        m = np.zeros((Wd, Wd), bool)
        for x0, y0, x1, y1 in M.get(key, []): m[int(y0 * wpc):int(y1 * wpc), int(x0 * wpc):int(x1 * wpc)] = True
        return m
    seeds = (rects('openRects'), rects('solidRects')) if 'openRects' in M else (ndi.binary_erosion(lane, iterations=6), ndi.binary_erosion(~lane, iterations=8))
    walk = classify(work, *seeds, Image.open(fix) if fix else None) & ~rects('blockRects')
    for P in M.get('blockPolys', []):                                                            # the foot of a painted object, by eye, in cells
        from PIL import ImageDraw
        m = Image.new('1', (Wd, Wd)); ImageDraw.Draw(m).polygon([(x * wpc, y * wpc) for x, y in P], fill=1); walk &= ~np.asarray(m)
    if M.get('groundRects'):                                                                     # only paving inside the kerbs is ground; specks inside it are cobbles, not objects
        walk &= rects('groundRects'); hl, k = ndi.label(~walk); size = np.bincount(hl.ravel()); walk |= size[hl] < 40
    side = np.abs(np.arange(Wd) / wpc - 20.0) >= 2.2; walk[int(39.0 * wpc):, side] = False          # nothing beside the exit's mouth (town.html EXIT_HALF_WIDTH 2.4): a step past the line there would not leave (check_town_exits.py)
    walk[:3] = False; walk[:, :3] = False; walk[:, -3:] = False                                    # one way out: the bottom edge only
    if base:                                                                                      # the crystal's stone base is solid: she saves standing in front of it
        yy, xx = np.mgrid[0:Wd, 0:Wd]; walk[((xx - base[0] * wpc) / (base[2] * wpc)) ** 2 + ((yy - (base[1] - 0.45) * wpc) / (0.55 * wpc)) ** 2 <= 1] = False
    c = lambda p: (int(p[1] * wpc), int(p[0] * wpc)); lab, _ = ndi.label(walk)
    need = {k: lab[c(g[k])] for k in ('startCell', 'savePoint', 'shopSpot')}
    if len(set(need.values())) != 1 or 0 in need.values():
        os.makedirs(out, exist_ok=True); qa(work, walk, os.path.join(out, vil + '-walk-qa-FAILED.jpg'))
        sys.exit('FAIL %s: gate, save spot and shop spot are not on one piece of paving: %s' % (vil, need))
    walk = lab == need['startCell']
    for _ in range(8):                                                                            # two corners of the ground touching at a point make a ring that repeats a vertex (the town refuses it): fill the notch
        a, b, c2, d2 = walk[:-1, :-1], walk[:-1, 1:], walk[1:, :-1], walk[1:, 1:]; p1 = a & d2 & ~b & ~c2; p2 = b & c2 & ~a & ~d2
        if not (p1.any() or p2.any()): break
        ys, xs = np.nonzero(p1); walk[ys, xs + 1] = True; ys, xs = np.nonzero(p2); walk[ys, xs] = True
    polys = polygons(walk, 1.0)
    for P in polys:
        for ring in P: assert len({(q['x'], q['y']) for q in ring}) == len(ring), 'a ring repeats a vertex'
    d = os.path.join(out, 'act1-hifi/town'); os.makedirs(d, exist_ok=True)
    im.save(os.path.join(d, vil + '-screen.png'), optimize=True); qa(work, walk, os.path.join(d, vil + '-walk-qa.jpg'))
    ref = json.load(open(os.path.join(ROOT, 'public/act1-hifi/town/frostwatch-walkable.json')))
    ref.update({'revision': 1, 'status': 'isles-installed', 'authority': 'TRACED from the installed painting by scripts/acts/install_isles.py (colour classes seeded by the layout guide, contour of the cleaned mask). Feet-only.',
                'coordinateSpace': dict(ref['coordinateSpace'], id=vil + '-town-art', width=Wd, height=Wd), 'width': Wd, 'height': Wd,
                'designDecisions': {'geometrySource': 'painting classified per pixel; no rectangles', 'curveRule': 'Ramer-Douglas-Peucker at 1.5 world px'},
                'regions': [{'id': '%s-ground-%d' % (vil, i), 'component': vil, 'role': 'town-ground', 'outer': p[0], 'holes': p[1:], 'joins': []} for i, p in enumerate(polys)]})
    json.dump(ref, open(os.path.join(d, vil + '-walkable.json'), 'w'))
    isle_id = ISLE_OF[vil]; own, donor, donor_npc = NPC_OF[vil]; sheet = lambda who: 'town/npc/%s-%s-4x3-64.png' % (donor, who)
    town = {'_comment': '%s: installed by scripts/acts/install_isles.py from %s. People borrow %s sheets until the village has its own.' % (vil, os.path.basename(src), donor),
            'id': vil, 'nameKey': 'map.' + vil, 'screen': 'town/%s-screen.png' % vil, 'walkable': 'town/%s-walkable.json' % vil,
            'cells': n, 'artPxPerCell': art, 'worldPxPerCell': wpc, 'startCell': g['startCell'], 'savePoint': g['savePoint'],
            'exit': {'cell': g['exitCell'], 'targetMapId': isle_id, 'toX': 10, 'toY': 21, 'axis': 'south', 'note': 'the road cell south of the isle village tile (10,20)'},
            'shopId': vil, 'shopCounter': g['shopSpot'],
            'npcs': [{'id': 'healer', 'dialogueKey': 'npc.healer', 'nameKey': 'npc.healer.name', 'sheet': sheet('healer'), 'cell': g['healer'], 'mapsTs': g['bundle']['healer']},
                     {'id': own, 'dialogueKey': 'npc.' + own, 'nameKey': 'npc.%s.name' % own, 'sheet': sheet(donor_npc), 'cell': g['villager'], 'mapsTs': g['bundle']['villager']},
                     {'id': 'shopkeeper', 'dialogueKey': 'npc.shopkeeper', 'nameKey': 'npc.shopkeeper.name', 'sheet': sheet('shopkeeper'), 'cell': g['shopkeeper'], 'mapsTs': g['bundle']['shopkeeper']}],
            'doors': [{'id': 'healer', 'cell': g['healer']}, {'id': 'shop', 'cell': g['shopSpot']}]}
    for n in town['npcs']: n['name'] = NAME_OF[n['id']]
    if M.get('counterBand'):                                                                      # the shop counter's front (cells): drawn again over the keeper's legs, so she stands behind it (town.html COUNTER BANDS)
        x0, y0, x1, y1 = M['counterBand']; town['occluders'] = [{'id': 'shop-counter', 'baseY': round(g['shopkeeper'][1] + 0.05, 2), 'polygon': [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]}]
    json.dump(town, open(os.path.join(d, vil + '-town.json'), 'w'), indent=1)
    tj = os.path.join(out, 'acts-hifi/towns.json'); src_tj = tj if os.path.exists(tj) else os.path.join(ROOT, 'public/acts-hifi/towns.json')
    T = json.load(open(src_tj)); T['towns'] = sorted(set(T['towns']) | {vil}); os.makedirs(os.path.dirname(tj), exist_ok=True); json.dump(T, open(tj, 'w'), indent=1, ensure_ascii=False)
    print('OK village %s: %d ground polygon(s), %d holes, paving %.1f%%' % (vil, len(polys), sum(len(p) - 1 for p in polys), 100 * walk.mean()))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('kind', choices=('isle', 'village')); ap.add_argument('id'); ap.add_argument('painting')
    ap.add_argument('--fix'); ap.add_argument('--out', default=os.path.join(ROOT, 'public')); ap.add_argument('--marks', help='default: design/codex-jobs/isles/marks/<id>.json when it exists')
    ap.add_argument('--grid', action='store_true', help='only write <out>/<id>-grid.jpg: the painting (shifted by the marks) under a numbered cell grid, for filling in the marks by eye')
    a = ap.parse_args()
    if a.grid:
        from PIL import ImageDraw
        M = load_marks(a.id, a.marks) or {}; im = Image.open(a.painting).convert('RGB').resize((1920, 1920), Image.LANCZOS)
        if a.kind == 'isle' and M.get('shiftPx'): im = shifted(im, *M['shiftPx'])
        dr = ImageDraw.Draw(im)
        for i in range(40):
            dr.line((i * 48, 0, i * 48, 1920), fill=(255, 0, 0)); dr.line((0, i * 48, 1920, i * 48), fill=(255, 0, 0))
            for j in range(40): dr.text((i * 48 + 3, j * 48 + 2), '%d,%d' % (i, j), fill=(255, 255, 0))
        os.makedirs(a.out, exist_ok=True); im.save(os.path.join(a.out, a.id + '-grid.jpg'), quality=85); print('grid:', os.path.join(a.out, a.id + '-grid.jpg')); sys.exit(0)
    (isle if a.kind == 'isle' else village)(a.id, a.painting, a.fix, a.out, a.marks)
