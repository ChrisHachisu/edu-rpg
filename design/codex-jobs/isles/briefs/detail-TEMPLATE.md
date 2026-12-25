DO THIS YOURSELF, one generation call with the built-in image tool, do not dispatch a sub-agent. Produce the image
and stop; do not review it, do not redraw it, do not ask another agent to improve it.

# Task: repaint one quarter of an APPROVED island map at full detail (@@ISLE@@, the @@WHERE@@ quarter)

TWO images are attached, in this order.
- IMAGE 1 is the picture to repaint: the @@WHERE@@ quarter of an island map that is ALREADY APPROVED, enlarged, so it is
  soft. It is the layout, the colours and the content, all three. **Repaint exactly this picture, sharper.**
- IMAGE 2 is approved overworld art from the same game at its true size. It shows only the FINISH to reach: how crisp
  the edges are and how much texture ground, snow, rock, trees and water carry. Take nothing else from it.

## OUTPUT
One RGB PNG, SQUARE, at the generator's native size. Write it to exactly this path:
    @@OUT@@
and print that absolute path on a line of its own. Do not resize, sharpen, posterize or palette-reduce it.

## RULES
- **Same picture.** Every shape stays where it is, to the pixel: coastline, road and its edges, every tree, rock, roof,
  wall, shadow. Same framing: IMAGE 1 fills the whole output, nothing is cropped, shifted, rotated or zoomed.
- **Same colours and light.** Do not brighten, darken, warm, cool or recolour anything. The four quarters are joined
  afterwards, so a change of tone or a moved shape shows as a seam.
- **Add nothing, remove nothing.** No new trees, rocks, paths, buildings, people, animals, text, borders or frames.
  The road stays clear from edge to edge of this quarter.
- **What changes is the finish only:** resolve the soft enlarged shapes into crisp painted detail at the density of
  IMAGE 2: clean edges, texture inside the shapes, small highlights and shadows that were blurred away.
- The outer 10% of the picture on every side overlaps a neighbouring quarter: be most faithful there.
- Top-down view as in IMAGE 1. No perspective change.

## REPORT
The absolute path, the pixel dimensions, and one line: anything you could not keep exactly as in IMAGE 1.
