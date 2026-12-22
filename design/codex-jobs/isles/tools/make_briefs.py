#!/usr/bin/env python3
"""Writes briefs/isle-<id>.md and briefs/village-<id>.md from one template each (python3 tools/make_briefs.py)."""
import os
HERE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ISLE = {
 'frostfallPeaks': dict(name='Frostfall Peaks', act='the snow country of Act 2', dng='an ICE CAVERN mouth: a tall cleft in blue glacier ice at the foot of the north-east massif, icicles over a dark opening, packed snow steps leading down to the road',
  what='A HIGH SNOW ISLAND in a cold dark-teal sea. Deep clean snowfields, three great snow-capped granite MASSIFS (each one a single broad mountain mass many cells wide, with ridges and shadowed gullies), groups of snow-laden firs, a few frost-rimmed boulders, a small frozen tarn.',
  road='a trodden path of packed grey-blue snow and exposed flagstones, clearly darker than the fresh snow, with low cairns at its bends',
  coast='pale ice shelves and dark wet rock stepping down into the sea, thin white foam; a few drifting floes offshore', portal='a round stone dais rimmed with frost, glowing pale blue runes'),
 'stormreachIsles': dict(name='Stormreach Isles', act='the windswept highlands', dng='the base of a TALL STORM SPIRE: a round tower of pale weathered stone with a bronze-bound arched door, lightning rods and torn pennants, standing on a rock shoulder',
  what='A STORM-LASHED SKY ROCK: a high plateau of wind-scoured grey stone and tough blue-green heath. Instead of sea, the island floats in a churning ocean of DARK STORM CLOUD (slate and indigo cloud tops, far below, a few lit by lightning). Three great bare crags (each one broad mass), wind-bent pines leaning east, standing stones.',
  road='a causeway of pale worn paving slabs, clearly lighter than the heath, with broken stone posts',
  coast='sheer cliff edges dropping into cloud, with a rim of pale rock and wisps of mist, no beach', portal='a round stone dais with bronze inlay, glowing sky-blue runes'),
 'sunkenTempleIsle': dict(name='Sunken Temple Isle', act='the warm southern coast', dng='the SUNKEN TEMPLE gate: a half-drowned portico of sand-coloured stone with two columns and a dark doorway, steps rising out of shallow water onto the road',
  what='DROWNED RUINS in a warm SHALLOW turquoise sea: a low sandy island of pale stone terraces, toppled columns, broken walls and mosaic floors half under clear shallow water, with palms and flowering scrub. Three large ruin-crowned rock outcrops (each one broad mass). The shallows show pale sand and sunken paving through the water.',
  road='an ancient processional way of large cream paving stones, clearly lighter than the sand and grass, with stumps of columns beside it',
  coast='wide pale beaches shelving gently into clear shallows, then deeper blue; soft foam lines', portal='a round mosaic dais ringed with short columns, glowing aqua runes'),
 'twilightRealm': dict(name='Twilight Realm', act='the haunted dusk lands', dng='a VOID GATE: a tall arch of black stone veined with violet light, set in the north-east crag, with a dark doorway and two violet braziers',
  what='AN ISLAND IN PERMANENT VIOLET DUSK: dark indigo-green turf, pale glowing mushrooms and star-flowers, three great dark crags of purple-black rock (each one broad mass), groups of bare silver-barked trees with lilac leaves, a still pool reflecting stars. It floats in a sea of deep violet mist with slow pale swirls.',
  road='a path of pale lilac-grey flagstones that catch the light, clearly lighter than the dark turf, with small violet lanterns on posts at its bends',
  coast='dark rock ledges fading into violet mist, a faint pale glow along the edge, no beach', portal='a round dais of black stone, glowing violet runes'),
}
VIL = {
 'frostfallVillage': dict(name='Frostfall Village', isle='frostfallPeaks', town='Frostwatch', what='A SNUG MOUNTAIN HAMLET in deep snow: steep-roofed cabins of dark timber on fieldstone footings, thick snow on the roofs, warm lit windows, woodpiles under the eaves. Landmark at the head of the main street: a stone BEACON CAIRN with a lit brazier.',
  lane='packed snow swept to grey-blue flagstones, clearly darker than the fresh snow', edge='snowdrifts, firs and low drystone walls'),
 'stormreachVillage': dict(name='Stormreach Village', isle='stormreachIsles', town='Ironkeep', what='A CLIFFTOP HAMLET built low against the wind: round-cornered houses of pale stone with slate roofs weighted by stones and chains, shuttered windows, wind vanes. Landmark at the head of the main street: a squat SIGNAL TOWER with a bronze bell.',
  lane='pale worn paving slabs, clearly lighter than the heath', edge='drystone windbreak walls, leaning pines and bare rock'),
 'sunkenTempleVillage': dict(name='Sunken Temple Village', isle='sunkenTempleIsle', town='Oasis Haven', what='A SCHOLARS\' CAMP among ruins: houses of sand-coloured stone built into old temple walls, flat roofs with awnings of faded blue and white cloth, potted palms, shallow water channels in stone troughs. Landmark at the head of the main street: a restored SHRINE with four columns.',
  lane='cream paving stones swept clean, clearly lighter than the sand and grass', edge='broken temple walls, palms and shallow pools'),
 'twilightVillage': dict(name='Twilight Village', isle='twilightRealm', town='Haunted Village', what='A QUIET DUSK HAMLET: tall narrow houses of dark timber and grey stone with violet-slate roofs, round lit windows glowing warm gold, lanterns on every porch, beds of glowing star-flowers. Landmark at the head of the main street: an old OBSERVATORY with a small copper dome.',
  lane='pale lilac-grey flagstones lit by lanterns, clearly lighter than the dark turf', edge='silver-barked trees, low stone walls and glowing mushrooms'),
}
HEAD = "DO THIS YOURSELF, one generation call with the built-in image tool, do not dispatch a sub-agent. Produce the image\nand stop; do not review it, do not redraw it, do not ask another agent to improve it.\n\n"
ISLE_T = HEAD + """# Task: paint the whole island map of {name}, top-down, for a 2D JRPG (Act 5 portal isle)

FOUR images are attached, in this order, and they do different jobs.
- IMAGE 1 is the LAYOUT GUIDE: a flat colour-key diagram of this island, the full picture, 40 x 40 cells. Blue = sea
  (here: {seaword}); off-white = open walkable ground; TAN = the road; dark grey blobs = mountain massifs; dark green
  blobs = groups of trees; RED block = the village; PURPLE disc = the dungeon entrance; CYAN ring = the portal dais.
  **Follow its arrangement closely: the coastline, the road and the three marked places must be where it shows them.**
  Its flat colours are a key, NOT a palette, and its blobs are positions, not shapes: paint real, irregular forms.
- IMAGE 2 is ALREADY-APPROVED overworld art from this same game ({act}). It sets the STYLE, the DRAWING DENSITY, the
  top-down view and the FINISH: how ground, coast, trees and mountains are drawn. Not the layout.
- IMAGE 3 is a native crop of an APPROVED painted town from this game: the same finish for anything built (the village,
  the entrance, the dais).
- IMAGE 4 is the painted floor of the dungeon that stands on this island. The island's rock, colour and mood must
  belong to the same place.

## OUTPUT
One RGB PNG, SQUARE, at the generator's native size. Write it to exactly this path:
    @@OUT@@
and print that absolute path on a line of its own. Do not resize, sharpen, posterize or palette-reduce it.

## THE ISLAND
{what}

## THE SHAPE OF IT -- follow IMAGE 1
- ONE island, in the middle of the picture, with **{seaword} on all four sides, at least 3 cells deep at every edge of
  the frame**. Only the small southern cape with the portal dais comes close to the bottom edge.
- **THE COAST IS SMOOTH AND NATURAL**: long flowing curves, bays and headlands as in IMAGE 1. Never a straight edge,
  never a stair-step of square cells, never a rectangular island. Coast treatment: {coast}.
- **THE ROAD** is {road}. It is 2 cells wide (about 62 px), unbroken, and runs exactly as the TAN line in IMAGE 1:
  from the portal dais at the bottom, west along the south shore, north up the west side to the village gate, then
  east across the middle of the island and north to the dungeon entrance. Nothing may stand on it.
- **THE PORTAL DAIS** (cyan ring, bottom centre): {portal}, about 2 cells across, flat on the ground.
- **THE VILLAGE** (red block): seen from outside as a cluster of four or five small roofs behind a low wall, about
  3.5 cells wide and 3 cells tall, standing just NORTH of the road with its GATE in the middle of its SOUTH side,
  opening onto the road. It matches IMAGE 3's finish and this island's materials.
- **THE DUNGEON ENTRANCE** (purple disc): {dng}. About 3.5 cells wide. Its dark opening faces SOUTH (down the
  screen) and the road runs straight into it.
- **MOUNTAINS: exactly the three great masses of IMAGE 1, each one a single broad mountain 7 to 10 cells across**,
  rising from a clear foot line to a ridge. **Never rows or scatterings of small identical peaks, never single
  spires, never a pattern of repeated cones.** Each massif sits on the land with its foot on the ground or in the
  sea; no thin strip of ground between a mountain and the sea.
- **TREES stand in the few groups IMAGE 1 shows**, each group a solid clump with a clear outline. No lone trees
  sprinkled over the open ground.
- Everything else is OPEN GROUND the player walks on: calm, readable, lightly textured, clearly different from rock,
  trees and sea. At least half of the island is open ground. Keep 2 cells of open ground on both sides of the road.

## WALKABLE CLARITY -- the game reads it out of your picture
The game traces where the player may walk from this painting. So every solid thing (mountain, tree clump, boulder,
building, water) needs a crisp, readable foot where it meets the open ground, and open ground must never look like
rock or water. Small ground detail (tufts, pebbles, cracks, flowers) is flat and low; anything tall is part of a
massif, a tree clump or a building.

## SCALE, WHICH IS FIXED
The picture is 40 cells across; one cell is about 31 px. The player is about 1.3 cells tall (40 px). A fir or palm is
1.5 to 2 cells tall; a village roof is 1 to 1.5 cells; a massif is 7 to 10 cells. Nothing else is taller than 2 cells.

## LIGHT, VIEW AND FINISH
Straight top-down map view with the slight southward lean of IMAGE 2 (you see the south faces of rock and trees). One
upper-left light, short shadows. Hand-drawn, hard-edged pixel art at IMAGE 2's density: individual stones, needles,
cracks, wave lines. Crisp boundaries between materials; shading in two to four discrete values per material, dithered
where a transition is needed. No airbrushed gradients, no blur, no bloom, no vignette. Draw it hard; do not filter a
soft image to fake it.

## FORBIDDEN
No people, no animals, no text, no labels, no numbers, no UI, no border, no frame, no grid, no compass, no map
legend. No straight coast. No small repeated mountain peaks. No second road, no bridge, no second island closer than
4 cells. No land touching the left, right or top edge of the frame. Nothing standing on the road.

## RETURN
The absolute path, the pixel dimensions, and one line each: sea on all four edges, the road unbroken from dais to
village to dungeon, three massifs and no small peaks. If a rule could not be met, say which.
"""
VIL_T = HEAD + """# Task: paint the {name} town screen, top-down, for a 2D JRPG (Act 5 portal isle village)

FOUR images are attached, in this order, and they do different jobs.
- IMAGE 1 is a native-resolution crop of {town}, an ALREADY-APPROVED town from this same game. It sets the STYLE, the
  DRAWING DENSITY and the FINISH, pixel for pixel. It is NOT the layout and NOT the palette.
- IMAGE 2 is the LAYOUT GUIDE: a flat colour-key diagram of this village, the full picture, 40 x 40 cells. Pale grey =
  walkable lanes and the square; brown blocks = houses; RED roof = the shop; GREEN roof = the healer; dark grey block =
  the landmark; cyan ring = the save spot in the square; grey-green = the country around. Follow its arrangement; its
  flat colours are a key, NOT a palette.
- IMAGE 3 is the painted floor of the dungeon on this island and IMAGE 4 is overworld art of the same kind of country:
  the village's ground, rock, plants and mood must belong to that place.

## OUTPUT
One RGB PNG, SQUARE, at the generator's native size. Write it to exactly this path:
    @@OUT@@
and print that absolute path on a line of its own. Do not resize, sharpen, posterize or palette-reduce it.

## THE VILLAGE
{what}
A SMALL place: six buildings and one landmark, no more.

## THE SHAPE OF IT -- follow IMAGE 2
- **ONE WAY IN AND OUT, AT THE BOTTOM (SOUTH)**: the main street runs DOWN to the bottom edge at the horizontal
  centre, 4 cells wide. That is the ONLY place walkable ground may touch the edge of the frame. The other three sides
  are closed by {edge}.
- The main street runs from the gate straight up to the landmark. A cross lane near the bottom and one near the top.
  In the middle, an open SQUARE about 12 cells wide and 7 cells tall, completely empty at its centre (the game puts
  the save crystal there).
- **THE VILLAGE FILLS THE PICTURE**: only 2 or 3 cells of country between the outermost building and the frame.

## WALKABLE CLARITY -- the most important rule, and the game reads it out of your picture
Every lane, the square and the way out are **{lane}**. That paving IS where the player may walk and it must form ONE
connected network.
- Lanes are 3 to 4 cells (95 to 125 px) of open, uncluttered paving with a continuous clear path along them.
- Ground clutter belongs against walls and in corners, NEVER in a lane or the square. Fewer, larger, deliberate props.
- No lamp posts, pillars, tall trees or anything tall standing inside the paving.

## BUILDINGS
- Every building is ONE coherent structure: one roof mass, one footprint, a door on the down-screen (south) facade,
  windows. Clear ground between neighbours. No two identical.
- **TWO BUILDINGS ARE SERVICES AND THE GAME NEEDS BOTH**, each instantly distinct, each with completely clear paving
  directly in front (south) of it, where the player stands to be served.
  **THE SHOP (right, on the lower cross lane).** Its ground floor opens onto the lane under a WIDE AWNING with a
  COUNTER across the full opening and goods on display. Do not draw a door and call it a shop.
  **THE HEALER (left, on the lower cross lane).** A healer's porch: drying herbs under the eaves, a stone water basin,
  a low bench, planted pots. Warm and domestic, clearly NOT the shop.

## SCALE, WHICH IS FIXED
The picture is 40 cells across; one cell is about 31 px. The player is about 68 px tall, just over two cells. A
cottage is about 200 px wide, the shop and the healer about 235 px, the landmark about 280 px. No building may be
near the player's height.

## LIGHT AND FINISH
One upper-left light, short shadows; lit windows and lanterns are welcome. Hand-drawn, hard-edged pixel art at IMAGE
1's density: individual roof tiles, stones, planks, window panes. Crisp boundaries between materials; two to four
values per material, dithered where needed. No airbrushed gradients, no blur, no bloom. Draw it hard.

## NOTHING MAY OVERHANG THE GROUND THE PLAYER WALKS ON
The game draws this picture flat and the player ON TOP of it. Keep every tall or projecting thing over its own
building or rough ground, never over paving. Awnings cover only the shop's own counter.

## FORBIDDEN
No people, no animals, no text, no labels, no lettered signs, no UI, no border, no grid. No second way out. No
clutter in a lane or the square. No repeated identical buildings.

## RETURN
The absolute path, the pixel dimensions, and one line each: the one south exit, shop and healer present with clear
ground in front, the square empty at its centre, lane width. If a rule could not be met, say which.
"""
SEA = {'frostfallPeaks': 'cold dark-teal sea', 'stormreachIsles': 'a sea of dark storm cloud', 'sunkenTempleIsle': 'warm shallow turquoise sea', 'twilightRealm': 'a sea of deep violet mist'}
for k, v in ISLE.items(): open(os.path.join(HERE, 'briefs', 'isle-%s.md' % k), 'w').write(ISLE_T.format(seaword=SEA[k], **v))
for k, v in VIL.items(): open(os.path.join(HERE, 'briefs', 'village-%s.md' % k), 'w').write(VIL_T.format(**v))
print('briefs:', sorted(os.listdir(os.path.join(HERE, 'briefs'))))
