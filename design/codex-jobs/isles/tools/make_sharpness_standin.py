#!/usr/bin/env python3
"""TEST ONLY: isle plates cut from ACCEPTED Act 5 overworld art, to judge how soft a 1254 px painting looks at 1920 px.

    python3 design/codex-jobs/isles/tools/make_sharpness_standin.py <out dir>

Stitches 4x4 ground chunks of public/act5-hifi (32 px per cell, the accepted look) and writes, as frostfallPeaks-plate.webp
candidates (copy one over the stand-in plate in a CLOUD dist; never into public/):
  upscaled.webp          1254 px crop -> 1920 (x1.53) + the installer's sharpen (130%, r0.9, t2): what install_isles.py makes today
  upscaled-plain.webp    the same without the sharpen
  native.webp            a 1920 px crop shown 1:1: what 2x2 detail paintings (each 1254 px for 20+ cells) would give
"""
import json, os, sys
from PIL import Image, ImageFilter
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
A = os.path.join(ROOT, 'public/act5-hifi'); M = json.load(open(os.path.join(A, 'manifest.json')))
by = {c['id']: c for c in M['chunks']}
c0, r0 = (int(v) for v in (sys.argv[2:4] if len(sys.argv) > 3 else (5, 5)))
big = Image.new('RGB', (2048, 2048))
for i in range(4):
    for j in range(4):
        c = by.get('c%d-r%d' % (c0 + i, r0 + j))
        if not c: sys.exit('no chunk c%d-r%d: pass another corner (col row)' % (c0 + i, r0 + j))
        big.paste(Image.open(os.path.join(A, c['ground'])).convert('RGB'), (i * 512, j * 512))
big.crop((0, 0, 1920, 1920)).save(os.path.join(out, 'native.webp'), quality=90, method=6)
small = big.crop((0, 0, 1254, 1254)); small.save(os.path.join(out, 'painting-1254.png'))
up = small.resize((1920, 1920), Image.LANCZOS)
up.save(os.path.join(out, 'upscaled-plain.webp'), quality=90, method=6)
up.filter(ImageFilter.UnsharpMask(radius=0.9, percent=130, threshold=2)).save(os.path.join(out, 'upscaled.webp'), quality=90, method=6)
print('wrote native.webp, upscaled.webp, upscaled-plain.webp, painting-1254.png in', out)
