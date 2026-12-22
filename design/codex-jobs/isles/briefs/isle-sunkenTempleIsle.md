DO THIS YOURSELF, one generation call with the built-in image tool, do not dispatch a sub-agent. Produce the image
and stop; do not review it, do not redraw it, do not ask another agent to improve it.

# Task: paint the whole island map of Sunken Temple Isle, top-down, for a 2D JRPG (Act 5 portal isle)

FOUR images are attached, in this order, and they do different jobs.
- IMAGE 1 is the LAYOUT GUIDE: a flat colour-key diagram of this island, the full picture, 40 x 40 cells. Blue = sea
  (here: warm shallow turquoise sea); off-white = open walkable ground; TAN = the road; dark grey blobs = mountain massifs; dark green
  blobs = groups of trees; RED block = the village; PURPLE disc = the dungeon entrance; CYAN ring = the portal dais.
  **Follow its arrangement closely: the coastline, the road and the three marked places must be where it shows them.**
  Its flat colours are a key, NOT a palette, and its blobs are positions, not shapes: paint real, irregular forms.
- IMAGE 2 is ALREADY-APPROVED overworld art from this same game (the warm southern coast). It sets the STYLE, the DRAWING DENSITY, the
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
DROWNED RUINS in a warm SHALLOW turquoise sea: a low sandy island of pale stone terraces, toppled columns, broken walls and mosaic floors half under clear shallow water, with palms and flowering scrub. Three large ruin-crowned rock outcrops (each one broad mass). The shallows show pale sand and sunken paving through the water.

## THE SHAPE OF IT -- follow IMAGE 1
- ONE island, in the middle of the picture, with **warm shallow turquoise sea on all four sides, at least 3 cells deep at every edge of
  the frame**. Only the small southern cape with the portal dais comes close to the bottom edge.
- **THE COAST IS SMOOTH AND NATURAL**: long flowing curves, bays and headlands as in IMAGE 1. Never a straight edge,
  never a stair-step of square cells, never a rectangular island. Coast treatment: wide pale beaches shelving gently into clear shallows, then deeper blue; soft foam lines.
- **THE ROAD** is an ancient processional way of large cream paving stones, clearly lighter than the sand and grass, with stumps of columns beside it. It is 2 cells wide (about 62 px), unbroken, and runs exactly as the TAN line in IMAGE 1:
  from the portal dais at the bottom, west along the south shore, north up the west side to the village gate, then
  east across the middle of the island and north to the dungeon entrance. Nothing may stand on it.
- **THE PORTAL DAIS** (cyan ring, bottom centre): a round mosaic dais ringed with short columns, glowing aqua runes, about 2 cells across, flat on the ground.
- **THE VILLAGE** (red block): seen from outside as a cluster of four or five small roofs behind a low wall, about
  3.5 cells wide and 3 cells tall, standing just NORTH of the road with its GATE in the middle of its SOUTH side,
  opening onto the road. It matches IMAGE 3's finish and this island's materials.
- **THE DUNGEON ENTRANCE** (purple disc): the SUNKEN TEMPLE gate: a half-drowned portico of sand-coloured stone with two columns and a dark doorway, steps rising out of shallow water onto the road. About 3.5 cells wide. Its dark opening faces SOUTH (down the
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
