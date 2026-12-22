# Isle sharpness (worker ISLERT, 22 Dec 2026)

An isle painting is 1254 px for 40 cells and is shown at 1920 px (x1.53); the overworld's art is 32 px per 33.6 px cell
(x1.05). Tested in the game at phone size (390x782 at 3x) with ACCEPTED Act 5 overworld art cut and resampled the same way
(`tools/make_sharpness_standin.py`). Picture: /mnt/project-files/edu-rpg/ship2026/islert/sharpness-side-by-side.png.

- x1.53 with NO sharpen: clearly softer than the overworld.
- x1.53 with the sharpen the installer already applies (130%, r0.9, t2: the owner's locked setting): edges are as crisp
  as the overworld's; what remains is that every painted mark is about 1.5 times larger (coarser), not blur.
- 1:1 (what 2x2 detail paintings give): the same as the overworld.

RECOMMENDED: keep the sharpen pass (it is in `scripts/acts/install_isles.py`, nothing to do), look at the Frostfall
SAMPLE in the game, and run the detail pass below only if the owner finds the sample coarse. Cost of the detail pass:
4 Codex pictures per isle (16 in all, about 35 minutes), and the risk that a quarter moves a shape (then that quarter
is repainted). The walk mask is traced from whatever is installed, so collision follows the detail master by itself.

## Detail pass, per isle
    python3 design/codex-jobs/isles/tools/make_detail_jobs.py frostfallPeaks design/codex-jobs/isles/picked/isle-frostfallPeaks.png
    cd design/codex-jobs/isles && TRIES=1 ./run.sh detail-frostfallPeaks          # on the Mac; 4 pictures in out/detail-frostfallPeaks-q<N>/
    python3 design/codex-jobs/isles/tools/join_details.py frostfallPeaks design/codex-jobs/isles/picked/isle-frostfallPeaks.png \
        out/detail-frostfallPeaks-q0/*-try1.png out/detail-frostfallPeaks-q1/*-try1.png out/detail-frostfallPeaks-q2/*-try1.png out/detail-frostfallPeaks-q3/*-try1.png \
        -o design/codex-jobs/isles/picked/isle-frostfallPeaks-detail.png
    python3 scripts/acts/install_isles.py isle frostfallPeaks design/codex-jobs/isles/picked/isle-frostfallPeaks-detail.png
Quarters are 22 cells with 4 cells of overlap; the join takes tone from the accepted master and cross-fades the overlap.
`join_details.py` prints how far the quarters disagree inside each join. Tested here on synthetic quarters only
(an accepted overworld crop cut into quarters, two of them shifted in tone, and rejoined: disagreement 0.0, no visible join); UNVERIFIED with real Codex repaints.
