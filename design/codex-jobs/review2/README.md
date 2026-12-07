# review2: image jobs for the owner's 7 Dec dungeon comments

Generation runs on the owner's Mac with `codex exec`. This folder is the package only: no image here
was generated. One brief = one job = one sheet. Anchors are copies of shipped game art, plus 3x
renders of today's in-game art so Codex can see what is wrong. Large sheets were re-saved as JPG at
1254 px or less, so every job attaches less than 2.6 MB in total (about 8 MB of attachments makes
image_gen fail without an error).

## Run

```
cd review2
bash run.sh                     # all 11 jobs, 3 tries each, one codex call at a time
bash run.sh shadow-enemy        # one job
TRIES=2 bash run.sh             # fewer tries; a try whose PNG exists is skipped
MODEL=... bash run.sh           # default gpt-5.6-sol
```
Use `bash run.sh`: the network mount drops the executable bit. Output goes to `out/<job>/<job>-try<N>.png`,
the log to `out/run.log`, and each call's transcript to `out/<job>/work-try<N>/codex.out`. The script stops
on a usage limit. On macOS it runs with no per-call timeout unless `timeout` or `gtimeout` is installed.

## Shared rules for the lead

- **Sprite jobs** return flat magenta (255,0,255). Key it to alpha, trim each cell, and check that no
  cell is EMPTY (`split_sheet` in `scripts/make_dungeon_assets.py`). Every sprite must be transparent.
- **Material jobs** return a square 2x2 RGB sheet (Act 1 sheets are 1254x1254): TL floor, TR wall,
  BL rubble, BR accent (`make_dungeon_materials.py` QUADRANTS). Quilt each quadrant into a tileable
  531x531 tile: Acts 2-5 use `scripts/acts/dungeons2/import_materials.py <id>`, Act 1 uses
  `make_dungeon_materials.py --quilt-only`.
- **Game sizes** below are world px (48 px = one cell; Acts runtime floors are 48 px/cell). Today every
  module sprite listed here is drawn in code onto a canvas at exactly that size (`K.tex` in
  `kit-a.js`). To install a PNG, ship it at 2x and load it with `setDisplaySize(<game size>)`. The Act 1
  crystal module already works this way (125x157 source shown at 60x75). Each swap is a small edit in
  that module, and the module must still fall back to the code-drawn art until the PNG has loaded.
- Judge every pick composited on its own dungeon floor at gameplay zoom, beside the shipped Act 1
  props (`anchors/style-act1-props-sheet.png`). Show the owner only that composite.
- Keep `public/` and `dist/` twins in sync (AGENTS.md rule 4). Never touch Crystal Cave generation
  (rule 6): the crystal jobs change pictures only.

## Jobs

| # | job | owner (7 Dec) | output | game size today |
|---|---|---|---|---|
| 1 | mat-stormNest | "paths should be right angles since it is a built structure" | 2x2 RGB sheet | 4 tiles of 531 |
| 2a | mat-desertTomb | "should have right angles and have brick walls" | 2x2 RGB sheet | 4 tiles of 531 |
| 2b | tomb-tablet | "the stone tablet ... does not match the game design quality" | 2 sprites, magenta | stele 48x64; slab 102..319 x 55..62 |
| 3 | bandit-wire-spikes | "the design of the trip wire ends and also the spikes" (hidden patch OK) | peg x3 + sprung patch, magenta | peg 14x20; patch 96x96 |
| 4 | shadow-enemy | "The enemy icon is really bad. It needs to match the game feel." | 2 sprites, magenta | 48x60 each |
| 5 | oasis-sluice | "The device looks too cheap." | 3 wheels + 2 housings, magenta | wheel 48x48; housing 56x46 |
| 6a | mine-props | "The artwork needs to be a bit more realistic so it fits better with the game." | 5 sprites, magenta | cart side 52x44, cart end 44x46, buffer 48x52, lever 48x52 (x2) |
| 6b | mine-track | same comment | 6 square tiles | 48x48 per cell (render master ~85.5 px/cell) |
| 7a | mat-crystalCave | "Really bad. The design does not match the game style and or the terrain." | 2x2 RGB sheet | 4 tiles of 531 |
| 7b | crystal-pillars | same comment | 8 sprites (4 colours x dim/lit), magenta | 60x75 each (source today 125x157) |
| 7c | crystal-plaque-barrier | same comment | 2 plaques + wall + 4 gems, magenta | plaque 92 / 112 wide (source 161x134 / 201x134); wall (n*48+26) wide at 229:128; gems 30-36 |

### 1 mat-stormNest
Anchors: Act 1 Sunken Cellar sheet (style) and today's stormNest f1 floor (soft-edged slabs over a bright day sky).
Ask: dressed walkway slabs, laid tower masonry, broken masonry, and a deep storm sky in the accent quadrant.
Install: the sheet named in `d2common.py` (`DUNGEONS["stormNest"].sheet = "mat-tower-sky"`, read from
`D2_CODEX`), then `import_materials.py stormNest`, `render_plan`, `export_runtime`. To paint the void
from the new sky quadrant, set `void_style="tex"`. That mode already exists in `render_plan.py`; today's
`"sky"` paints a procedural day sky. Runtime output: `public/acts-dungeons/stormNest/stormNest-f*-material.webp`.
Check: joints are straight and square, the floor is clearly lighter than the wall, and the sky reads as dark storm, not day.
**Not art:** the "right angles" part is geometry. `render_plan.py` draws soft, organic floor edges for
every dungeon. Square edges for built dungeons (stormNest, desertTomb) are a renderer change for the
lead, and no sheet can deliver them.

### 2a mat-desertTomb
The same pipeline, using sheet `mat-tomb` (`d2common.py`). The floor is square flags, the wall is
sandstone brick courses, and the rubble is broken brick. The accent quadrant is not used by today's
desertTomb config (`top_accent=0`, no hazards). It is still filled so the sheet keeps the 2x2 contract.
The glyph plates are slabs drawn by the renderer plus glyphs drawn by the module, and are unaffected.
The right-angle note from job 1 applies here too.

### 2b tomb-tablet (`glyph-plates.js`)
- Stele: `texTablet2`, 48x64, drawn at cell centre -10 px, with its contact shadow at y~58. Install at 96x128.
- Order slab: `texSlab(ord)`, shown above the stele while she stands near. Its size depends on the glyph
  count n (2..9 across today's plans): pitch 40 / 36 / 33 for n<=5 / <=7 / more, giving width n*pitch+22
  and height pitch+22. The code cuts the glyphs into the face at x = 9+pitch/2+i*pitch, y = (h-4)/2.
  Install as a 3-slice (left cap | tileable middle | right cap) at 2x height. The code then draws
  `glyph()` on top, as it does now.
Check: the slab middle is plain along its whole length (no baked symbols), and the stone matches the desertTomb floor.

### 3 bandit-wire-spikes (`tripwires-and-spikes.js`)
- Peg: `texPeg`, 14x20, one at each end of a wire. Its centre sits 5 px above the wire line, so the
  wire meets the peg at y~15 of 20. The cord must leave the knot at that height. The wire itself stays
  a code-drawn hairline. Install at 28x40. Wires run both horizontally and vertically, and one sprite
  serves both. If the knot reads wrong on vertical wires, mirror the peg or rotate the knot in code.
- Sprung spikes: `texSpikes(sc,true)`, 96x96 (2x2 cells). The hidden patch `texSpikes(sc,false)`
  stays as it is (the owner accepted it). Its holes sit at x=14+23i, y=16+22j (i,j=0..3), so the sprung
  art must keep a 4x4 grid close to those spots. Install at 192x192.
Check: the peg is small and does not read as a lamp post, and the spikes read as iron sprung from the same holes.

### 4 shadow-enemy (`shadow-freeze.js`)
`texShadow(sc,frozen)` is 48x60, drawn at cell centre -10 px, bobbing ±3 px while it prowls. It swaps to
the frozen state while the crystals shine. The code adds a red eye glow (ADD blend, tint 0xff3355, 6 px
above centre, i.e. y~24 of 60) and the violet danger pool, so neither should be painted in.
Anchors: the battle monster `monster-shadow.png`, which is what she fights (`ctx.battle('shadow')`),
plus `shadowWisp` and `wraith` for monster finish. Install at 96x120.
Check: both states share one outline, the prowling sprite is the same creature as the battle sprite,
and the frozen one reads as frozen at 48x60 on the shadowCave floor in the dim phase.

### 5 oasis-sluice (`sluice-wheels.js`)
- Wheel: `texWheel2(id)`, 48x48, centre 30 px above the housing foot. It rotates about its centre: 0
  means as found, π means turned (tweened half a turn). The hub inlay names the wheel: 1 red diamond,
  2 green disc, 3 violet triangle, matching the sill inlays cut from `a-art/oasis.webp`. Install at 96x96.
- Housing: `texHousing`, 56x46, origin (0.5,1) at the cell foot +2. Install at 112x92.
- Gate states: the module has only one housing today, and its state is shown by the wheel's handle up
  or down. Using the closed/open pair means setting the housing texture from `turned(ctx,id)` in `load`
  and `_apply`, a few lines.
Check: the wheel still looks right upside down, and the colours match the sill inlays.

### 6a mine-props (`mine-carts.js`)
Cart side 52x44 (track east-west) and end 44x46 (track north-south), buffer 48x52, lever 48x52 with
`texLever(side)` (0 leans toward the first branch, 1 toward the second). All are drawn at cell centre
-2..-4 px. Install at 2x. The switch blade stays code-drawn.
Check: no toy look (no stripes, no bright red knob), and the side and end views are clearly the same cart.

### 6b mine-track
Today the rails are drawn by code into the floor picture (`render_plan.py draw_rails`). Track runs
through cell centres with the rail centre lines at ±0.19 cell (`RAIL_OFF`, which the cart module also
uses). Curves are quarter circles of radius 0.5 cell about the shared corner, there are 3 ties per cell,
and the trestle cells (`+`) carry beams over the chasm. Installing the tiles means swapping `draw_rails`
for tile stamping at the render master (~85.5 px/cell, `LATTICE_SCALE` 57/32 x 48), then re-rendering
and re-exporting ironMine f1-f4. That is a renderer task for the lead. Keep the rail gauge.
Check: the tiles join edge to edge with no seam (straight to curve to junction), and the gauge matches the cart wheels.

### 7a mat-crystalCave
Anchors: the Misty Grotto sheet (sibling), `floor-codex.jpg` (the look the owner never rejected), a
Misty f1 render, and today's in-game shot. Quilt with `make_dungeon_materials.py --quilt-only`.
**Integration is not decided:** Crystal Cave is the engine's procedural 100x100 map, drawn by
`dq-tiles.js` as a flat repeating tile, and no material renderer runs on it today. The options are the
Acts runtime material shader or per-floor bakes of the generated floors, rendering only. Generation
must not change (AGENTS.md rule 6).

### 7b crystal-pillars and 7c crystal-plaque-barrier (`a1-crystal-order.js`, art in `a1-art/crystal/`)
- `dim0-3` and `lit0-3` (kind 0 blue diamond, 1 red circle, 2 green hexagon, 3 gold star): origin
  (0.5,1), `setDisplaySize(60,75)`. Keep a 4:5 frame (today 125x157). Lit fades over dim, so the two
  must line up pixel for pixel. The code adds the soft halo.
- `plaque-blank` (3 gems, 161x134, shown 92 wide) and `plaque-blank-wide` (4 gems, 201x134, shown
  112 wide). The code paints 34 px gems centred at y=44 across x 24..W-24, with order dots at y=69. The
  new blank must keep a plain face over that band, or `plaqueTex` must be re-tuned.
- `barrier` (229x128): one sprite per straight run, shown (n*48+26) wide with its aspect kept.
  Vertical runs stretch it to the run's height.
- `gem0-3` (36/30/34/30 px): used on the plaque and in the grades K-2 order panel.
Check: everything composited on the 7a floor, and the plaque matches its Act 1 sibling.

## Could not be checked from here
- Today's Acts 2-5 source sheets (`D2_CODEX=/home/user/work/codex/out`) are not in this container. The
  "current" anchors for stormNest and desertTomb are therefore the shipped f1 floor renders.
- The current sprite anchors were rendered from each module's own canvas code in headless Chrome,
  outside the game: same pixels, but without the game's lamp darkness.
