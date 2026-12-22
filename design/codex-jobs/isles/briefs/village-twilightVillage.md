DO THIS YOURSELF, one generation call with the built-in image tool, do not dispatch a sub-agent. Produce the image
and stop; do not review it, do not redraw it, do not ask another agent to improve it.

# Task: paint the Twilight Village town screen, top-down, for a 2D JRPG (Act 5 portal isle village)

FOUR images are attached, in this order, and they do different jobs.
- IMAGE 1 is a native-resolution crop of Haunted Village, an ALREADY-APPROVED town from this same game. It sets the STYLE, the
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
A QUIET DUSK HAMLET: tall narrow houses of dark timber and grey stone with violet-slate roofs, round lit windows glowing warm gold, lanterns on every porch, beds of glowing star-flowers. Landmark at the head of the main street: an old OBSERVATORY with a small copper dome.
A SMALL place: six buildings and one landmark, no more.

## THE SHAPE OF IT -- follow IMAGE 2
- **ONE WAY IN AND OUT, AT THE BOTTOM (SOUTH)**: the main street runs DOWN to the bottom edge at the horizontal
  centre, 4 cells wide. That is the ONLY place walkable ground may touch the edge of the frame. The other three sides
  are closed by silver-barked trees, low stone walls and glowing mushrooms.
- The main street runs from the gate straight up to the landmark. A cross lane near the bottom and one near the top.
  In the middle, an open SQUARE about 12 cells wide and 7 cells tall, completely empty at its centre (the game puts
  the save crystal there).
- **THE VILLAGE FILLS THE PICTURE**: only 2 or 3 cells of country between the outermost building and the frame.

## WALKABLE CLARITY -- the most important rule, and the game reads it out of your picture
Every lane, the square and the way out are **pale lilac-grey flagstones lit by lanterns, clearly lighter than the dark turf**. That paving IS where the player may walk and it must form ONE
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
