# Installing accepted isle and village paintings

State on 22 Dec 2026 (workers ISLES, then ISLERT). Tested = run here; UNVERIFIED = not run or not built.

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
6. Cloud build and checks: `sh scripts/acts/build_cloud_dist.sh /home/user/work/<track>/dist`, serve it, then
   `scripts/auto/checks/isles.cjs` (the whole walk, for every isle in isles.json: must be 0 fail), `isle-skip.cjs`,
   `automap.cjs`, `scripts/acts/probe/town-looks.cjs` for the installed villages, and the Act 5 playthrough legs.
   LOOK at the shots of isles.cjs ($PT_SHOTS): feet on the ground at the coast and under the massifs, people in the lanes.
7. Sharpness: if the installed isle reads coarse beside the overworld, DETAIL.md has the detail pass (4 pictures an isle).
`--out DIR` on either command writes a preview tree instead of `public/`.

## The painting's own places (ISLE2, 22 Dec 2026): do this for EVERY isle
A painter does not keep to the layout guide (Frostfall try 3: cave 5 cells east, village and portal 3 to 4 cells north,
road one cell wide). The game now takes the places from the painting; nothing is warped. Per isle, the same five steps:
1. Grid sheet: `python3 scripts/acts/install_isles.py isle <isle> <painting.png> --grid --out /tmp/g` and open `/tmp/g/<isle>-grid.jpg`
   (the painting under numbered 48 px cells).
2. Fill `design/codex-jobs/isles/marks/<isle>.json` by eye (copy `marks/frostfallPeaks.json`):
   - `shiftPx` [dx,dy]: move the picture so the road runs down the middle of a cell column and her soles (the bottom edge
     of her cell) fall on the horizontal road. Rerun step 1 with the marks file in place to see the shifted grid.
   - `portal`, `village`, `dungeon`: the cell she steps INTO (disc centre, gate arch, dark of the mouth);
     `arrive`: the cell she stands on coming out (portal: the disc cell itself; village: the road cell under the gate;
     dungeon: the step in front of the mouth).
   - `roadSeeds`: five or six cells that are plainly paved. `openRects` / `solidRects`: a few rectangles of plain ground
     and of sea, massif, trees, pond, buildings (colour samples for the classifier; they force nothing).
   - `open` / `block` (single cells) and `blockRects` (plateau tops that read as ground) only after looking at the QA sheet.
3. `python3 scripts/acts/install_isles.py isle <isle> <painting.png>`: stops with FAIL if the three arrival cells are not
   on one piece of ground or under 80% of the found road is paved. LOOK at `public/acts-hifi/isles/<isle>-walk-qa.jpg`:
   red = blocked, yellow dots = road cells at her feet, squares = doors, rings = arrivals. Then delete the QA sheet.
   More marks when the paint needs them (px of the SHIFTED 1920 px plate unless noted; see `marks/stormreachIsles.json`,
   `marks/twilightRealm.json`): `blockPolys` (the foot of a tree, boulder, hut or massif the colours missed), `blockPx` (the same
   as rectangles), `fadePx` (the plate runs out into one colour, `sea` in isles.json: for cloud or mist around the isle, or land
   that runs off the painting), `patches` ([x0,y0,x1,y1,dx,dy] in px of the UNshifted plate: lays the painting's own paint over a
   thing that stands in the road), `roadLine` (corner cells of the road when paving and grass are too alike for the search).
   Open cells she cannot walk to a cell at a time are closed by the script (Frostfall had ten).
4. Village: `python3 scripts/acts/install_isles.py village <village> <painting.png>`.
   When the painter left the guide's lanes give `openRects` / `solidRects` (colour samples), `blockRects` and `blockPolys` in cells
   (fractions allowed; `marks/twilightVillage.json`). `counterBand` [x0,top,x1,bottom] is the shop counter's front: the
   keeper stands behind it (put `shopkeeper` 0.4 cells below its top edge). If the square has no save crystal,
   `marks/<village>.json` sets the game's own crystal into the picture (see `marks/frostfallVillage.json`); the same file
   may override `startCell`, `savePoint`, `shopSpot`, `healer`, `villager`, `shopkeeper` when the houses moved.
5. Manifests: on the Mac `python3 scripts/build_acts_hifi_manifest.py` (needs cv2; in the cloud add the village id to
   `towns` in `public/acts-hifi/manifest.json` by hand), then `write_gate_manifest.py` and `--check`; build a cloud dist and
   run `scripts/auto/checks/isles.cjs` (walks every installed isle by its marks), `isle-skip.cjs`, `automap.cjs`.
When stone and ground share one colour (Sunken Temple, ISLE4): `blockPx` = one rectangle per painted column, ruin or building in px of the
shifted 1920 px plate; `roadCorners` = the road's corners by eye, walked straight between them. The QA sheet has a green bar at her soles
in every cell she can stand on: no bar may lie on an object. Village: `openRects`/`solidRects` are colour samples (cells) that replace the
guide's lanes, `groundRects` the paving inside its kerbs: nothing outside them is ground.
After the last isle: `node scripts/auto/jump/build.cjs --cells` (testers' Jump menu follows the painted doors), then the gate manifest.
Runtime: `acts-runtime.js` "MARKS" and `isleArrival`. An isle entry without `arrive` keeps the bundle's cells as before.
Tested on the real Frostfall paintings: isles.cjs 27 pass, 0 fail.

## What is tested (in the rendered game, one Chromium, stand-in pictures = the layout guides, put into a cloud dist
by `tools/standin_dist.sh`; nothing of the stand-in is in public/)
- PASS `scripts/auto/checks/isles.cjs`, 26 of 26: portal -> isle (plate drawn, no pines/peaks/canopy/props, painting
  there from the first frames) -> mask in the engine's grid, a blocked cell stops her -> a real random fight, won, back on the painting -> encounter roll runs -> corner
  map and full map show the painting under the fog -> road to the village -> she arrives at the gate spot -> walks,
  talks to the villager, is healed, opens and leaves the shop, saves -> out by the gate onto the isle's road -> road to
  the dungeon mouth -> in -> out -> portal -> overworld. Also: a save standing where the painting has sea is put on
  open ground; `qok-isle-art=0` gives the procedural isle back.
- PASS isle-skip.cjs 16/0, automap.cjs 87/0, and from the story's own record on the painted Frostfall: push-ice.cjs
  115/0 (enters from the isle, leaves to it) and playthrough segment a5l 3/0 (walks off the isle, compass).
- PASS a lost and restored WebGL context on the isle: the plate is fetched again and drawn (picture checked).

## How the isle runs (public/acts-hifi/acts-runtime.js, "painted portal isles")
- Only isles listed in `isles.json`; the others keep the procedural look. Off switch `localStorage qok-isle-art=0`.
- COLLISION IS PER CELL. Measured: an isle is the bundle's stepped map; no continuous solver runs there. The mask is read
  under her feet for each cell (the strip 48 to 55 px below the cell's top, 20 px wide) and written into the grid: open
  (0) where at least half of it is ground, blocked (4) otherwise. Road, village, dungeon and portal tiles are never
  changed. So she stops up to one cell (48 px) short of a painted edge. Finer than that needs the continuous solver on
  isles: not built.
- People: the village borrows healer, shop keeper and elder sheets (see the town json). The save crystal is PAINTED
  (the village brief asks for it at the save spot); the game adds the "Save" button there. Nothing draws a crystal
  sprite, so a village painting without a crystal in its square must be repainted or fixed.
- UNVERIFIED: the three other isles and villages (no stand-in was installed for them; same code, same map layout);
  real paintings (mask quality on painted snow, sand, dusk); a real device.
