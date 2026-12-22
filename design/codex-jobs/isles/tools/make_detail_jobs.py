#!/usr/bin/env python3
"""DETAIL PASS (only if the accepted isle master reads soft in the game; see DETAIL.md).

    python3 design/codex-jobs/isles/tools/make_detail_jobs.py frostfallPeaks picked/isle-frostfallPeaks.png

Cuts the ACCEPTED master (square, usually 1254 px for 40 cells) into 2x2 quarters of 22 cells with a 4-cell overlap,
enlarges each to the master's size and writes, for run.sh:
  detail/<isle>/q<N>-ref.png      the quarter, enlarged (IMAGE 1 of its job: the picture to repaint, soft)
  briefs/detail-<isle>-q<N>.md    its brief (from briefs/detail-TEMPLATE.md)
  detail/<isle>/jobs.txt          the four job lines for run.sh (`./run.sh detail-<isle>-q0` ... or `./run.sh detail-<isle>`)
Quarters: q0 top-left, q1 top-right, q2 bottom-left, q3 bottom-right. Cells 0..22 and 18..40 on each axis.
"""
import os, sys
from PIL import Image
HERE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
CELLS, Q, STEP = 40, 22, 18
ANCHOR = {'frostfallPeaks': 'style-overworld-act2.jpg', 'stormreachIsles': 'style-overworld-act1.jpg', 'sunkenTempleIsle': 'style-overworld-act1.jpg', 'twilightRealm': 'style-overworld-act5.jpg'}
WHERE = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
if __name__ == '__main__':
    isle, src = sys.argv[1], sys.argv[2]
    im = Image.open(src).convert('RGB'); W = im.size[0]
    if im.size[0] != im.size[1]: sys.exit('master must be square')
    d = os.path.join(HERE, 'detail', isle); os.makedirs(d, exist_ok=True)
    tpl = open(os.path.join(HERE, 'briefs', 'detail-TEMPLATE.md'), encoding='utf8').read(); lines = []
    for n in range(4):
        cx, cy = (n % 2) * STEP, (n // 2) * STEP; k = W / CELLS
        box = (cx * k, cy * k, (cx + Q) * k, (cy + Q) * k)                     # fractional: the quarters must agree to the sub-pixel in the overlap
        im.resize((W, W), Image.LANCZOS, box=box).save(os.path.join(d, 'q%d-ref.png' % n))
        job = 'detail-%s-q%d' % (isle, n)
        open(os.path.join(HERE, 'briefs', job + '.md'), 'w', encoding='utf8').write(tpl.replace('@@ISLE@@', isle).replace('@@WHERE@@', WHERE[n]))
        lines.append('%s detail/%s/q%d-ref.png anchors/%s' % (job, isle, n, ANCHOR[isle]))
    open(os.path.join(d, 'jobs.txt'), 'w').write('\n'.join(lines) + '\n')
    print('wrote 4 quarters and briefs for %s; run: ./run.sh detail-%s' % (isle, isle))
