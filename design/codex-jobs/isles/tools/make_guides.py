#!/usr/bin/env python3
"""Layout guides and style anchors for the four Act 5 portal isles and their villages.

    python3 design/codex-jobs/isles/tools/make_guides.py          # writes guides/*.png|json and anchors/*.jpg

Source of truth: data/mapdata.json, the map arrays read out of the running game (frozen bundle, 22 Dec 2026).
ISLE: 40x40 cells of 48 px. Fixed by the bundle on all four: portal tile 9 at (20,38) (she arrives on it), village tile 6
at (10,20), dungeon tile 7 at (25,10), a 2-cell road portal -> village -> dungeon. Everything else (forest, peaks) is
random per isle and is REPLACED: the painting decides it, the walk mask is traced from the painting.
The guide draws one island with a smooth coast and >= 3 cells of sea on every side, big mountain masses (never single
spires) and forest groups, all clear of the road. The same land shape is written as guides/<isle>-land.png (1 px per
world px / 4) for the installer's check that the painting kept the road walkable.
VILLAGE: the bundle's 16x16 map, shown by the painted-town path at 40 cells (x2.5): healer (3,12), shop keeper (12,12),
villager (12,5), save (8,10), one gate bottom centre. Identical in all four villages.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
HERE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
MAPS = json.load(open(os.path.join(HERE, 'data/mapdata.json')))
ISLES = {'frostfallPeaks': ('frostfallVillage', 'frostfallCavern', 11), 'stormreachIsles': ('stormreachVillage', 'stormreachSpire', 23),
         'sunkenTempleIsle': ('sunkenTempleVillage', 'sunkenTempleDungeon', 37), 'twilightRealm': ('twilightVillage', 'twilightDungeon', 51)}
G = 1254                      # what Codex returns for a square picture
KEY = {'sea': (40, 96, 170), 'land': (226, 232, 222), 'road': (196, 160, 104), 'mtn': (88, 88, 96), 'forest': (36, 104, 56),
       'village': (214, 60, 52), 'dungeon': (140, 60, 190), 'portal': (40, 210, 220)}

def isle_layout(isle, seed):
    d = np.array(MAPS[isle]['data']); n = 40; S = 8           # work at 8 px per cell, smooth, then scale
    road = np.isin(d, (1, 6, 7, 9))
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n * S, 0:n * S] / S
    cx, cy = 18.5 + rng.uniform(-1, 1), 22.0
    th = np.arctan2(yy - cy, xx - cx); r = np.hypot((xx - cx) / 15.0, (yy - cy) / 16.5)
    wob = sum(a * np.sin(k * th + p) for k, a, p in zip((2, 3, 5, 7), (.07, .08, .05, .03), rng.uniform(0, 6.28, 4)))
    land = r < 0.86 + wob
    near = ndi.binary_dilation(np.kron(road, np.ones((S, S), bool)), iterations=int(3.2 * S))   # 3 cells of land round the road
    land |= near
    edge = np.ones_like(land); edge[3 * S:-3 * S, 3 * S:-3 * S] = False                       # >= 3 cells of sea at the frame...
    edge[36 * S:, 16 * S:25 * S] = False; land &= ~edge                                        # ...but the portal cape reaches row 39
    land = ndi.gaussian_filter(land.astype(float), 1.6 * S) > 0.5                             # smooth, natural coast
    land |= ndi.binary_dilation(np.kron(road, np.ones((S, S), bool)), iterations=int(1.5 * S))
    land = ndi.gaussian_filter(land.astype(float), 0.5 * S) > 0.5
    keep = ndi.binary_dilation(np.kron(road, np.ones((S, S), bool)), iterations=int(2.0 * S))   # nothing solid within 2 cells of the road
    inner = ndi.binary_erosion(land, iterations=int(1.2 * S))
    def blobs(k, rad, tries):
        out = np.zeros_like(land); got = 0
        for _ in range(tries):
            if got >= k: break
            bx, by = rng.uniform(5, 35), rng.uniform(5, 34); a, b = rng.uniform(*rad), rng.uniform(*rad); t = rng.uniform(0, 3.14)
            u = (xx - bx) * math.cos(t) + (yy - by) * math.sin(t); v = -(xx - bx) * math.sin(t) + (yy - by) * math.cos(t)
            e = (u / a) ** 2 + (v / b) ** 2 < 1
            if (e & keep).any() or (e & ~land).mean() > 0.02 or (e & out).any(): continue
            out |= e; got += 1
        return ndi.gaussian_filter(out.astype(float), 0.4 * S) > 0.5
    mtn = blobs(3, (3.2, 5.5), 4000)                                                           # three big massifs, no spires
    keep2 = keep | ndi.binary_dilation(mtn, iterations=S)
    forest = np.zeros_like(land)
    for _ in range(4000):
        if ndi.label(forest)[1] >= 6: break
        bx, by = rng.uniform(5, 35), rng.uniform(5, 34); a, b = rng.uniform(1.6, 3.2), rng.uniform(1.6, 3.2)
        e = ((xx - bx) / a) ** 2 + ((yy - by) / b) ** 2 < 1
        if (e & keep2).any() or (e & ~inner).any() or (ndi.binary_dilation(e, iterations=S) & forest).any(): continue
        forest |= e
    return d, road, land, mtn, forest, S

def isle_guide(isle, seed):
    d, road, land, mtn, forest, S = isle_layout(isle, seed)
    n = 40; rgb = np.zeros((n * S, n * S, 3), np.uint8); rgb[:] = KEY['sea']
    rgb[land] = KEY['land']; rgb[forest] = KEY['forest']; rgb[mtn] = KEY['mtn']
    rgb[np.kron(road, np.ones((S, S), bool))] = KEY['road']
    im = Image.fromarray(rgb).resize((G, G), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.2)); dr = ImageDraw.Draw(im); c = G / n
    dr.rectangle([8.5 * c, 17.2 * c, 12 * c, 20 * c], fill=KEY['village'])                     # village: 3.5 x 2.8 cells, its gate on the road at (10,20)
    dr.ellipse([23.6 * c, 7.4 * c, 27.4 * c, 10.6 * c], fill=KEY['dungeon'])                   # dungeon mouth: opening faces south onto (25,10)
    dr.ellipse([19.4 * c, 37.4 * c, 21.6 * c, 39.6 * c], outline=KEY['portal'], width=9)       # portal ring on the south cape
    im.save(os.path.join(HERE, 'guides', isle + '-guide.png'))
    Image.fromarray((land * 255).astype(np.uint8)).save(os.path.join(HERE, 'guides', isle + '-land.png'))
    spec = {'isle': isle, 'cells': n, 'worldPx': n * 48, 'guidePx': G, 'pxPerCellGuide': round(c, 3),
            'portal': [20, 38], 'village': [10, 20], 'dungeon': [25, 10], 'roadCells': [[int(x), int(y)] for y, x in zip(*np.nonzero(road))],
            'seaMarginCells': 3, 'landShare': round(float(land.mean()), 3)}
    json.dump(spec, open(os.path.join(HERE, 'guides', isle + '-guide.json'), 'w'), indent=1)
    return spec

VCELLS, VK = 40, 2.5           # village plate: 40 town cells for the bundle's 16 (x2.5); 30 art px per cell = 1200 px, under Codex's 1254
def village_guide(vil):
    c = G / VCELLS; im = Image.new('RGB', (G, G), (120, 150, 110)); dr = ImageDraw.Draw(im)   # country
    P = lambda x, y: (x * VK * c, y * VK * c)
    lane = (214, 214, 214)
    def rect(x0, y0, x1, y1, col): dr.rectangle([*P(x0, y0), *P(x1, y1)], fill=col)
    rect(6.8, 4.2, 9.2, 16, lane)            # main street up from the one gate (bottom centre)
    rect(1.8, 12.6, 14.2, 14.0, lane)        # south cross lane: healer (west) and shop (east) stand on it
    rect(1.8, 4.2, 14.2, 6.2, lane)          # north cross lane with the villager
    rect(5.6, 8.6, 10.4, 11.4, lane)         # the square, save spot at its centre (8,10)
    rect(1.6, 10.2, 4.8, 12.5, (60, 170, 80))    # healer: GREEN roof, porch faces the south lane
    rect(10.6, 10.2, 14.4, 12.5, (214, 60, 52))  # shop: RED roof, counter faces the south lane
    for x0, y0, x1, y1 in ((1.6, 1.4, 4.6, 4.0), (10.4, 1.4, 14.4, 4.0), (1.6, 6.6, 4.8, 9.0), (11.0, 6.6, 14.4, 9.0)): rect(x0, y0, x1, y1, (150, 110, 80))
    rect(5.4, 1.2, 9.8, 3.6, (90, 90, 100))  # landmark at the head of the main street
    x, y = P(8, 10); dr.ellipse([x - 16, y - 16, x + 16, y + 16], outline=(40, 210, 220), width=6)
    im.save(os.path.join(HERE, 'guides', vil + '-guide.png'))
    b = lambda x, y: [round(x * VK, 2), round(y * VK, 2)]
    json.dump({'village': vil, 'cells': VCELLS, 'artPxPerCell': 30, 'worldPxPerCell': 16, 'scaleFromBundle': VK,
               'exitCell': b(8, 15.8), 'startCell': b(8, 14.4), 'savePoint': b(8, 10), 'healer': b(3, 13.0), 'shopkeeper': b(12.5, 12.6), 'shopSpot': b(12.5, 13.4),
               'villager': b(12, 5.2), 'bundle': {'healer': [3, 12], 'shopkeeper': [12, 12], 'villager': [12, 5], 'save': [8, 10], 'exit': [8, 15]}},
              open(os.path.join(HERE, 'guides', vil + '-guide.json'), 'w'), indent=1)

def jpg(im, name, q=88):
    if max(im.size) > G: im = im.resize((G, int(G * im.size[1] / im.size[0])), Image.LANCZOS)
    im.convert('RGB').save(os.path.join(HERE, 'anchors', name), quality=q)

def anchors():
    T = os.path.join(ROOT, 'public/act1-hifi/town')
    for town in ('frostwatch', 'ironkeep', 'oasisHaven', 'hauntedVillage', 'portSapphire'):
        im = Image.open(os.path.join(T, town + '-screen.png')); w = im.size[0]
        jpg(im.crop((w // 2 - 627, w - 1254 - 60, w // 2 + 627, w - 60)), 'style-town-%s.jpg' % town)          # native crop round the gate
    for act, c0, r0 in ((1, 3, 4), (2, 3, 4), (5, 2, 2)):
        base = os.path.join(ROOT, 'public/act%d-hifi/chunks' % act, 'base' if act == 1 else 'ground'); mo = Image.new('RGB', (1024, 1024)); ok = 0
        for j in range(2):
            for i in range(2):
                for ext in ('webp', 'png', 'jpg'):
                    p = os.path.join(base, 'c%d-r%d.%s' % (c0 + i, r0 + j, ext))
                    if os.path.exists(p): mo.paste(Image.open(p).convert('RGB').resize((512, 512)), (i * 512, j * 512)); ok += 1; break
        if ok == 4: jpg(mo, 'style-overworld-act%d.jpg' % act)
        else: print('WARN overworld anchor act', act, 'chunks found', ok)
    for isle, (vil, dng, seed) in ISLES.items():
        p = os.path.join(ROOT, 'public/acts-dungeons', dng, dng + '-f1-material.webp')
        if os.path.exists(p): im = Image.open(p); jpg(im.crop((0, 0, min(im.size[0], 1536), min(im.size[1], 1536))), 'dungeon-%s.jpg' % dng)
        else: print('WARN no painted floor for', dng)

if __name__ == '__main__':
    for isle, (vil, dng, seed) in ISLES.items():
        s = isle_guide(isle, seed); village_guide(vil); print(isle, 'land share', s['landShare'], 'road cells', len(s['roadCells']))
    anchors()
