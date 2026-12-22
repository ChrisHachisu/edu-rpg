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

def isle(isle_id, src, fix, out):
    g = json.load(open(os.path.join(PKG, 'guides', isle_id + '-guide.json'))); n = g['cells']; W = n * 48
    im = Image.open(src).convert('RGB')
    if im.size[0] != im.size[1]: sys.exit('painting must be square, got %s' % (im.size,))
    work = im.resize((960, 960), Image.LANCZOS)                                        # classify at 24 px per cell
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
    walk &= ~built                                                                      # the village and the entrance are buildings: only their road cell is ground
    walk &= ndi.binary_dilation(land, iterations=36)                                   # the open sea is never ground (1.5 cells of slack for the painted coast)
    lab, _ = ndi.label(walk); px = lambda c: (int(c[1] * 24 + 12), int(c[0] * 24 + 12))
    ids = {k: lab[px(g[k])] for k in ('portal', 'village', 'dungeon')}
    road_ok = float(walk[ndi.binary_erosion(roadpx, iterations=5)].mean())
    if road_ok < 0.97 or len(set(ids.values())) != 1 or 0 in ids.values():
        qa(work, walk, os.path.join(out, isle_id + '-walk-qa-FAILED.jpg'))
        sys.exit('FAIL %s: road walkable %.3f (need 0.97), components %s. The painting put something on the road or broke it: repaint, or pass --fix.' % (isle_id, road_ok, ids))
    walk = lab == ids['portal']                                                         # one connected ground: no stranded pockets
    d = os.path.join(out, 'acts-hifi/isles'); os.makedirs(d, exist_ok=True)
    plate = sharpen(im.resize((W, W), Image.LANCZOS)); plate.save(os.path.join(d, isle_id + '-plate.webp'), quality=90, method=6)
    Image.fromarray(walk).resize((W, W), Image.NEAREST).convert('1').save(os.path.join(d, isle_id + '-walk.png'), optimize=True)
    im.resize((160, 160), Image.LANCZOS).save(os.path.join(d, isle_id + '-mini.png'))
    qa(work, walk, os.path.join(d, isle_id + '-walk-qa.jpg'))
    idx = os.path.join(d, 'isles.json'); J = json.load(open(idx)) if os.path.exists(idx) else {'schema': 'qok-isles-v1', 'cellPx': 48, 'isles': {}}
    J['isles'][isle_id] = {'plate': isle_id + '-plate.webp', 'walk': isle_id + '-walk.png', 'mini': isle_id + '-mini.png', 'cells': n,
                           'portal': g['portal'], 'village': g['village'], 'dungeon': g['dungeon'], 'walkShare': round(float(walk.mean()), 4)}
    json.dump(J, open(idx, 'w'), indent=1)
    print('OK isle %s: road %.3f walkable, ground %.1f%% of the map, one component' % (isle_id, road_ok, 100 * walk.mean()))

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

def village(vil, src, fix, out):
    g = json.load(open(os.path.join(PKG, 'guides', vil + '-guide.json'))); n, art, wpc = g['cells'], g['artPxPerCell'], g['worldPxPerCell']
    A, Wd = n * art, n * wpc; im = Image.open(src).convert('RGB').resize((A, A), Image.LANCZOS)   # 1254 -> 1200: a slight downscale, no upscaling
    work = im.resize((Wd, Wd), Image.LANCZOS)                                                    # classify at world px (16 per cell)
    guide = np.asarray(Image.open(os.path.join(PKG, 'guides', vil + '-guide.png')).convert('RGB').resize((Wd, Wd), Image.NEAREST)).astype(int)
    lane = np.abs(guide - 214).sum(-1) < 30
    walk = classify(work, ndi.binary_erosion(lane, iterations=6), ndi.binary_erosion(~lane, iterations=8), Image.open(fix) if fix else None)
    walk[:3] = False; walk[:, :3] = False; walk[:, -3:] = False                                    # one way out: the bottom edge only
    c = lambda p: (int(p[1] * wpc), int(p[0] * wpc)); lab, _ = ndi.label(walk)
    need = {k: lab[c(g[k])] for k in ('startCell', 'savePoint', 'shopSpot')}
    if len(set(need.values())) != 1 or 0 in need.values():
        os.makedirs(out, exist_ok=True); qa(work, walk, os.path.join(out, vil + '-walk-qa-FAILED.jpg'))
        sys.exit('FAIL %s: gate, save spot and shop spot are not on one piece of paving: %s' % (vil, need))
    walk = lab == need['startCell']; polys = polygons(walk, 1.0)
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
    json.dump(town, open(os.path.join(d, vil + '-town.json'), 'w'), indent=1)
    tj = os.path.join(out, 'acts-hifi/towns.json'); src_tj = tj if os.path.exists(tj) else os.path.join(ROOT, 'public/acts-hifi/towns.json')
    T = json.load(open(src_tj)); T['towns'] = sorted(set(T['towns']) | {vil}); os.makedirs(os.path.dirname(tj), exist_ok=True); json.dump(T, open(tj, 'w'), indent=1, ensure_ascii=False)
    print('OK village %s: %d ground polygon(s), %d holes, paving %.1f%%' % (vil, len(polys), sum(len(p) - 1 for p in polys), 100 * walk.mean()))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('kind', choices=('isle', 'village')); ap.add_argument('id'); ap.add_argument('painting')
    ap.add_argument('--fix'); ap.add_argument('--out', default=os.path.join(ROOT, 'public')); a = ap.parse_args()
    (isle if a.kind == 'isle' else village)(a.id, a.painting, a.fix, a.out)
