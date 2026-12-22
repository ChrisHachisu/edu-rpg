# isles: paint the four Act 5 portal isles and their villages (owner ruling 22 Dec 2026)

Owner: paint them (not skip), Codex-painted at the quality of Act 1 and the painted towns, never kitbash; blockers
traced to the painting, never rectangles; smooth natural coasts; no miniature mountain spires; no seams; a SAMPLE first.

## Run (on the Mac, where `codex` is)
    cd design/codex-jobs/isles && nohup caffeinate -i bash run.sh sample > out-sample.log 2>&1 &
`sample` = `isle-frostfallPeaks` + `village-frostfallVillage`, 3 tries each (6 pictures, about 2 minutes each).
`bash run.sh` runs all 8 jobs (24 pictures, about 50 minutes); tries whose output exists are skipped.
Pictures land in `out/<job>/<job>-tryN.png`; if a log line says `files=0`, look in `out/<job>/work-tryN/`.

## Facts (read from the running game, data/mapdata.json)
- The four isles are 40x40 cells of 48 px. The same on all four: portal tile at (20,38) where she arrives, village tile
  (10,20), dungeon tile (25,10), one 2-cell road portal -> village -> dungeon (97 cells). Only the random trees and
  peaks differ, and the paintings replace those. Encounters are per map (whole isle), no zones to keep.
- The four villages are the SAME 16x16 map: healer (3,12), shop keeper (12,12), one villager (12,5), save (8,10), gate
  bottom centre, leaving to the isle at (10,20).

## Design
- ISLE: one painted plate per isle. The island is smaller than the map (about 40% land, at least 3 cells of sea on every
  side), so the square mountain border goes and the coast is a painted curve. Codex returns 1254x1254: 31 px per cell,
  shown at 48 (x1.53). One picture means no seam is possible. It is softer than the overworld (32 px per 33.6 px cell);
  judge that on the sample in the game before the other three are painted.
- VILLAGE: one painted plate per village through the painted-town path (town.html), at 40 town cells x 30 art px =
  1200 px, a slight DOWNSCALE of Codex's 1254, so it is as sharp as the accepted towns.
- Walk masks are traced from each painting by `scripts/acts/install_isles.py` (see INSTALL.md).

## Files
- `tools/make_guides.py` writes `guides/` (layout guide per isle and village, land shape, json facts) and `anchors/`
  (crops of accepted towns, overworld plates and each isle's own painted dungeon floor). `tools/make_briefs.py` writes
  `briefs/` from one template per kind, with each place's identity.
- `INSTALL.md`: from accepted painting to game art, and what is tested.
