# review3: image jobs for the owner's 8 Dec ask ("no other cartoonish assets")

Owner, 8 Dec: "Make sure we don't have any other assets that are the cartoonish ones and swap them all
with the more detailed ones." On 7 Dec the review2 props (bandit pegs/spikes, shadow, sluice, mine
cart kit, crystal kit) replaced code-drawn shapes with painted sprites. This package covers every
remaining A and B item of the audit (`/home/user/work/r3/audit/INVENTORY.md`, contact sheets in
`/mnt/project-files/edu-rpg/r3audit/`). Generation runs on the owner's Mac with `codex exec`. This
folder is the package only: no image here was generated.

One brief = one job = one sheet. Every job attaches the shipped Act 1 props sheet
(`anchors/style-act1-props-sheet.png`, the review2 style anchor) plus a 3x crop of today's in-game look
(`anchors/current-<job>.jpg`, taken at 390x844, deviceScaleFactor 1, gameplay zoom, cloud dist). Every
job attaches less than 1.9 MB (limit 2.6 MB).

## Run

```
cd review3
bash run.sh                     # all 9 jobs, 3 tries each, one codex call at a time
bash run.sh void-block          # one job
TRIES=2 bash run.sh             # fewer tries; a try whose PNG exists is skipped
MODEL=... bash run.sh           # default gpt-5.6-sol
```
Same script as review2 (only the job list changed). Use `bash run.sh`: the network mount drops the
executable bit. Output goes to `out/<job>/<job>-try<N>.png`, the log to `out/run.log`, each call's
transcript to `out/<job>/work-try<N>/codex.out`. It stops on a usage limit. On macOS it runs with no
per-call timeout unless `timeout` or `gtimeout` is installed.

## Shared rules for the lead

- Every job returns flat magenta (255,0,255). Key it to alpha, trim each cell, check that no cell is
  EMPTY (`split_sheet` in `scripts/make_dungeon_assets.py`).
- **Game sizes** are world px (48 px = one cell). Every sprite below is drawn in code today
  (`K.tex` in kit-a.js or `K.canvasTex` in kit-b.js) at exactly that size. Ship the PNG at 2x and show
  it with `setDisplaySize(<game size>)`, as review2 did (`r2-art/`, switch `qok-r2-sprites`). The module
  must keep falling back to the code-drawn art until the PNG has loaded.
- Paired states (dim/lit, off/on, dormant/lit) must line up pixel for pixel: check by overlaying.
- Judge every pick composited on its own dungeon floor at gameplay zoom beside the shipped Act 1
  props. Show the owner only that composite.
- Keep `public/` and `dist/` twins in sync (AGENTS.md rule 4).

## Jobs

| # | job | prio | module / key | output | game size today | install at |
|---|---|---|---|---|---|---|
| 1 | shadow-crystals | A | `shadow-freeze.js` `texCrystal(sc,lit)` | 2 sprites, dim + lit | 48x60 | 96x120 |
| 2 | frost-bell | A | `push-ice.js` `bellTex` (`d2b_bell`) | 1 sprite | 48x64 | 96x128 |
| 3 | forge-lever | A | `lava-channels.js` `leverTex(on)` + atlas frames `lever0/1` | 2 sprites, off + on | 48x60 | 96x120 |
| 4 | void-block | A | `drifting-blocks.js`, `b-art/void-block.png` | 1 sprite | 144x166 | 288x332 |
| 5a | tomb-glyphs-1 | A | `glyph-plates.js` `texGlyph(name)` | 5 glyphs x dormant/lit | 96x96 | 192x192 |
| 5b | tomb-glyphs-2 | A | same | 4 glyphs x dormant/lit | 96x96 | 192x192 |
| 6 | tomb-door | A | `glyph-plates.js` `texDoor` (`d2a_tombdoor`) | 1 sprite for the whole 3-cell door | 3 x 48x64 today, one 48x160 | 96x320 |
| 7 | ruins-hints | A | `cracked-walls.js` `texHint(type)`, `texBreach` rubble | 3 floor patches + 6 rubble chunks | 48x48; chunks 4..14 px | 96x96; chunks 2x |
| 8 | forge-troughs | B | `lava-channels.js` `tileTex` + atlas rows `t*`/`r*` (`b-art/forge.webp`) | 5 trough + 5 turntable tiles | 96x96 (2x2 cells) | 192x192 |

### 1 shadow-crystals (Shadow Cave f1-f5, 2-8 per floor)
Drawn at cell centre -8 px (`texCrystal`, origin centre), y-sorted at `cell bottom -6`. The lit texture is
swapped in when the shine passes 0.4; the code adds the ADD halo (`texGlow` 192x192) and, with
`qok-d4-looks`, a rim overlay `texCrystalRim` (the shards' upper edges drawn over her). With the painted
art the rim overlay must be derived from the new lit sprite (its upper part) or dropped.

### 2 frost-bell (Frostfall Cavern f1-f6, one per room)
`bellTex` 48x64, origin (0.5,1) at the cell foot -2. Ringing tweens the sprite's angle to 9 degrees and
back four times, so one upright sprite is all that is needed.

### 3 forge-lever (Volcanic Forge f1-f7, one per hall)
`leverTex(on)` 48x60, origin (0.5,1) at the cell foot -4, depth 9.5. Off leans left (-0.6 rad), on leans
right (+0.6). Once `b-art/forge.webp` has loaded the module uses the atlas frames `lever0` (96,288) and
`lever1` (144,288), which still carry the red-ball look: replace those frames, or set the lever
textures from the new PNGs in `setLever`.

### 4 void-block (Void Rift f1-f6)
`b-art/void-block.png` 144x166: 3x3 cells of top (144x144) plus a 22 px front face, origin (0,0) at the
lane's top-left. The code moves it along its lane and draws the glowing join strips (`joinTex`) where
it meets a ledge, and the faint lane rails. The top edges must stay straight.

### 5 tomb-glyphs (Desert Tomb f1-f5; 9 glyphs used: sun moon snake ankh eye bird scarab reed hand)
`texGlyph(name)` 96x96, drawn white at the centre of each 3x3-cell plate (144 px) and tinted: dormant
`0x4a3620` at alpha 0.8, lit `0xffd35a` plus an ADD glow (`texGlow` 160x160) and a 1.25 -> 1 scale pop.
With painted art set the texture per state (dormant / lit) and drop the tint. The same glyphs appear
at 0.36 scale in the grades 1-2 "Order" HUD strip and are cut into the tablet's order slab
(`texSlab` draws `glyph()`); use the lit glyphs there too (`water`, `star`, `jar` are spares no plan uses).

### 6 tomb-door (Desert Tomb, every plate room, 7 doors, always 3 cells in a vertical run)
Today one 48x64 `texDoor` per door cell at cell centre -8, so three boxes stacked with an eye each.
The new art is one 48x160 sprite covering the run (top at the first cell's top -16), y-sorted at the
last cell's bottom -2. It is destroyed when the room is solved (no open state).

### 7 ruins-hints (Scorched Ruins f1-f5, 1-3 secrets per floor)
`texHint(type)` 48x48 on the hint cell: `sign` (the scratched note) -> note, `ember glow` -> embers,
`loose stones` -> stones. `soot trail` and `draught in the ash` stay code-drawn (they are effects; see C).
`texBreach` scatters 26 + 9 rubble squares (2..10 px) along the broken ends of an opened wall: stamp the six
painted chunks there instead, scaled 0.5..1. Keep the hints subtle (owner: "neither too hard nor too obvious").

### 8 forge-troughs (Volcanic Forge f1-f7) - B
A trough tile is 2x2 cells (96x96); `open` is a mask of N/E/S/W. Today the 15 masks are pre-rendered
into the atlas (rows `t1..t15` plain, `r1..r15` turntable, `i1..i15` molten iron) by
`scripts/acts/mech-e4/make_art.py`, lit from the upper left, and shown unrotated. The job paints the 5
base shapes (end N, straight N-S, corner N-E, tee N-E-S, cross) x plain/turntable; the 15 masks follow by
rotating in `make_art.py`. Rotating moves the light: re-shade there, or accept it (the rotation of a
turntable is the mechanic). The channel stays about a quarter tile wide through the centre so the
existing molten-iron frames (`i*`) still sit in it.

## Not a new job (A, art already exists)
- **Tomb tablet stele + order slab** (`glyph-plates.js` `texTablet2` 48x64, `texSlab`): review2 job
  `tomb-tablet` produced three tries (`../review2/out/tomb-tablet/`, contact
  `../review2/contact/tomb-tablet-contact.jpg`), never installed. Pick and install those; re-run review2's
  brief only if the owner rejects them.
- **Iron Mine rails**: review2 `mine-track` tiles exist, not installed (renderer task, see review2 README 6b).

## C items: no job (minor, or effects that already read as light)
| item | module / key | where | note |
|---|---|---|---|
| guard lantern | `guard-lanterns.js` `lanternTex2` 24x36 | demonBarracks f1-f6 | tiny in the demon's claw; reads fine |
| guard light pools | `guard-lanterns.js` `soft()` / `put()` | demonBarracks | soft light, an effect |
| forge furnace | atlas frame `furnace` 96x84 (code `furnaceTex`) | volcanicForge | relief-lit from the floor, reads painted |
| forge mold frame / cast deck | `moldTex` (atlas 288,288 / 192,288) | volcanicForge | textured from the floor material |
| molten iron in troughs | atlas `i1..i15` | volcanicForge | reads as molten metal |
| storm bolts, ground flash, terrace glow | `storm-terrace.js` `boltTex2`, `flashTex`, `maskTex` | stormreachSpire f1-f6 | light effects; the glow is a soft mask over the painted stone |
| gust streaks, chevrons, window glow | `gust-walkways.js` `texWind`, `texChevron` | stormNest f1-f5 | thin flat dashes over the sky; could become a painted wind-streak strip later |
| void join glow | `drifting-blocks.js` `joinTex` | voidRift | light effect |
| mine switch blade | `mine-carts.js` `drawBlade` | ironMine | thin steel line on the painted rails (review2 kept it) |
| hunter eyes / wake halo | `maze-hunter.js` `eyesTex`, halo circle | sunkenTempleDungeon | glow on the monster sprite |
| mirror film, floor sheen, swap chip | `mirror-rooms.js` `filmTex`, `sheenTex`, `badgeTex` | demonCastle | light effects; the chip is HUD |
| portal halo | `matching-portals.js` halo circle | twilightDungeon | effect; ring + swirl are painted |
| shadow aura, danger ring | `shadow-freeze.js` `texAura`, ring graphics | shadowCave | effects |
| plate glow, plate sink, wrong-plate red flash | `glyph-plates.js` `texGlow`, `texSink`, red fill | desertTomb | effects; the red flash is a flat full-plate fill (could become a red glow) |
| cracked-wall crack lines | `cracked-walls.js` `texCrack` | scorchedRuins | meant to be faint |
| soot trail, ash draught | `cracked-walls.js` `texHint('soot trail')`, `texAsh` | scorchedRuins | soft specks / puffs |
| slide puffs | `slide-ice.js` circles | frozenLake | short effect |
| frozen lake ice rocks | floor render props (not a module) | frozenLake | painted, but sit on a white ring like a sticker |
| reef tide water | `a1-tide.js` (act1-water-r2.png) | coastalReef | painted water; its edge is blocky (mask resolution), a code fix |
| fireflies, torch glow | `a1-light.js` `glowTex` | whisperingWoodsCave, mistyGrotto | soft lights; torches are painted into the floor |
| tripwire hairline, hidden spike patch | `tripwires-and-spikes.js` | banditHideout | owner accepted on 7 Dec |
