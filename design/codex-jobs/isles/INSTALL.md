# Installing accepted isle and village paintings

State on 22 Dec 2026 (worker ISLES). Tested = run here; UNVERIFIED = not run or not built.

## Steps
1. Pick one try per job (owner sees the sample first). Copy the picks to `design/codex-jobs/isles/picked/<job>.png`.
2. Village:
       python3 scripts/acts/install_isles.py village frostfallVillage design/codex-jobs/isles/picked/village-frostfallVillage.png
   writes `public/act1-hifi/town/frostfallVillage-{screen.png,walkable.json,town.json,walk-qa.jpg}` and adds the id to
   `public/acts-hifi/towns.json`. Delete the `-walk-qa.jpg` before commit (review picture only).
3. Isle:
       python3 scripts/acts/install_isles.py isle frostfallPeaks design/codex-jobs/isles/picked/isle-frostfallPeaks.png
   writes `public/acts-hifi/isles/frostfallPeaks-{plate.webp,walk.png,mini.png,walk-qa.jpg}` and `isles.json`.
4. LOOK at both `-walk-qa.jpg` sheets (blocked ground is tinted red). Wrong spots: paint a fix picture (opaque green =
   walkable, opaque red = blocked, same size as the painting) and rerun with `--fix fix.png`. The script stops with FAIL
   if the road is not walkable end to end, or if gate, save spot and shop are not on one piece of paving.
5. `python3 scripts/build_acts_hifi_manifest.py`, then `python3 scripts/acts/write_gate_manifest.py` and `--check`.
6. Cloud build and checks: `sh scripts/acts/build_cloud_dist.sh /home/user/work/isles/dist`; then
   `scripts/auto/checks/isle-skip.cjs` (switch off: every portal still opens its isle), `automap.cjs`,
   `scripts/acts/probe/town-looks.cjs` for the four villages, and the Act 5 playthrough legs.
`--out DIR` on either command writes a preview tree instead of `public/`.

## What is tested
- PASS (offline): both commands on the stand-in pictures (the layout guides). Isle: road 100% walkable, one connected
  ground, mask edge follows the picture's shapes, village and entrance blocked except their road cell. Village: one
  polygon traced along the lanes, exit on the bottom edge only.
- PASS (in the game, one Chromium): the stand-in village plate is drawn by the town path under the name "Frostfall
  Village" after adding the id to the manifest's town list. No page errors.
- UNVERIFIED in the game: walking in the village, healer, shop, save spot, villager, the gate back to the isle at
  (10,21), entering by the isle's village tile. The probe's stick did not move her in the town frame and she stood at
  the top-left lane, not at `startCell`: the first thing to look at.
- NOT BUILT: the isle's runtime. Nothing draws `acts-hifi/isles/<isle>-plate.webp` yet. Needed, in
  `public/acts-hifi/acts-runtime.js` (additive):
    1. on an isle listed in `isles.json`: add the plate as one image at (0,0), depth just over dq-tiles' `dqterrain` (1)
       and under the hero; drop dq-tiles' procedural pines and peaks (the depth-5 overlay container) and `ISLE_TINT`;
    2. collision from `<isle>-walk.png` at her soles. Candidate hook: `window.__QOK_ACTS__.free`, which dq-tiles'
       `a1mFree` already calls on 'ow' maps. Whether the continuous solver runs on isles at all is not checked; if it
       does not, the mask must also write the bundle's tile grid (tile 4 where a cell is under 50% ground);
    3. keep tiles 6, 7, 9 and the road cells as they are (transitions are the bundle's own);
    4. corner map and full map: use `<isle>-mini.png` (how the map reads isles today is not checked).
- NOT BUILT: village people of their own (they borrow healer, shop keeper and elder sheets of Frostwatch, Ironkeep,
  Oasis Haven and Haunted Village), and any "in front of the hero" layer. None is planned: as in the round-3 towns,
  nothing tall may stand in walkable ground, so the hero is always drawn over the plate.
