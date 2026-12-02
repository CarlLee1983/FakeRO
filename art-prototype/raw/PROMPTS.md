# Image generation prompts

All dates use the Asia/Taipei time zone. Each PNG is a copy of the built-in image tool’s saved generation.

## [rat-sheet.png](rat-sheet.png)

Generated 2026-12-03.

### Saved generation

```text
Create an original game animation sprite sheet of a small passive meadow creature called a grass rat. It is a round, cute chibi fantasy mouse with pale green-beige fur and a leafy tuft on its head. Use a top-down three-quarter view suitable for a 2D action RPG, hand-drawn moderate-resolution pixel art, a soft bright pastel palette, and a crisp one-pixel dark outline. Preserve the creature's design, scale, colors, proportions, and tuft in all cells, with changes limited to the animation pose and viewing direction.

The canvas is a wide rectangle, exactly TWELVE columns by TWO rows, with exactly TWENTY-FOUR drawings, one isolated sprite per cell. Each row has precisely 12 sprites. The cells have equal size and perfectly regular horizontal centers at 1/24, 3/24, 5/24, ... 23/24 of canvas width and vertical centers at 1/4 and 3/4 of canvas height. The two rows share the same column centers. Use one uniform cell pitch from edge to edge, no extra external margin or special gaps between motions. Keep every pose within its own cell, with generous magenta padding around all sprites, including the tails, and room for full attack and flattened collapse silhouettes. A collapsed sprite stays centered horizontally in its cell.

Top row: the grass rat faces toward the viewer, looking down-screen, and the face is visible. Bottom row: the same grass rat faces fully away, looking up-screen, and only the back, ears, tuft and tail are visible. Apply the following identical left-to-right animation order independently to both rows: column 1 idle neutral, column 2 idle breathing, column 3 walk step 1, column 4 walk step 2, column 5 walk step 3, column 6 walk step 4, column 7 attack windup, column 8 bite lands as the creature lunges in its facing direction, column 9 attack recovery, column 10 death collapse begins, column 11 death lying flattened, column 12 death final flattened pose. All 24 cells contain a visible creature.

Background is perfectly flat solid pure MAGENTA (#FF00FF), edge to edge, including all clear space between and around sprites. No text, no labels, no numerals, no visible grid lines, no panel borders, no background shading or gradients, no ground, no shadows on the background, no motion streaks, no objects or particles. Count twelve poses left to right in each of the two rows.
```

## [hero-south.png](hero-south.png)

Generated 2026-12-03.

### First generation · visual reference for both hero sheets

```text
Create an original production sprite atlas for a small fantasy web game. Draw exactly TWELVE full-body animation cels of ONE chibi adventurer, all facing south toward the viewer, in ONE horizontal row. The camera is above and in front: we see the crown of the head, shoulders and boot tops. Keep that angle, model, scale and equipment throughout.

The young adventurer has tousled chestnut hair with one upturned forelock, a short sea-glass teal tunic belted at the waist, a cropped warm apricot cape clasped at the throat, stubby brown boots and a plain leaf-shaped silver short sword with an ochre guard held in their right hand (the viewer’s left in the idle pose). Clear, friendly face. Original hand-drawn pixel art, moderate resolution with carefully placed square pixels, crisp one-pixel dark plum outlines, small connected clusters of flat pastel shading. Give the poses clear weight and a lively silhouette.

Invisible geometry: horizontal filmstrip of twelve equal cells, one distinct figure in the middle of EACH cell. Twelve cell centers at the odd multiples of 1/24 of the full width. Prefer a 1536 by 128 image with 128 by 128 cells. If the canvas is taller, keep every pose on a common horizontal baseline halfway down the page in that exact twelve-column spacing. Reserve enough room for the blade and the fallen body. Complete every silhouette within its own cell with clear air on all sides. No wrapping into a second row.

Left to right the twelve cels show:
1. Calm idle, sword resting at side.
2. Idle inhale, shoulders rise slightly, cape lifts one pixel.
3. Walk, left boot forward.
4. Walk, passing step, knees dip.
5. Walk, right boot forward.
6. Walk, opposite passing step, cape bobs.
7. Attack wind-up, elbow draws sword across one shoulder.
8. Attack contact, strong low forward stance, blade extended in a broad sideways swing. Keep any blade arc short and inside this cel.
9. Attack follow-through, sword ends low on the other side.
10. Defeat, knees buckle and head dips.
11. Defeat, tips to one side and collapses.
12. Defeat, lies still, low and flat on the ground, still visible.

Background everywhere outside the figure is perfectly uniform opaque key magenta, exact RGB (255,0,255), hexadecimal #FF00FF. No shadow or marks on the background. No writing, numbering, labels, grid lines, borders or other imagery.
```

### Saved generation · spacing edit of the first generation

```text
Correct the spacing in this original twelve-frame adventurer animation sheet so it can be sliced at exact twelfths. Preserve the same character, view, colors, hand-drawn pixel treatment, crisp single-pixel dark outlines and the twelve poses in exactly their existing order. Use the existing image as the art and pose reference.

Return a 2172 by 724 wide canvas with ONE row of TWELVE sprites. Each invisible cell is 181 pixels wide. Uniformly shrink ALL twelve drawings to about 65% of their reference size. The largest sword pose and both fallen poses must be narrower than 130 pixels. Center each COMPLETE silhouette (including the sword) in its own cell, even when the action is asymmetric. The required centers in pixels are x = 90, 271, 452, 633, 814, 995, 1176, 1357, 1538, 1719, 1900, 2081. Give even the widest sprite 20 or more pixels of empty pink on each side within its cell. Ground every sprite at the same baseline, leaving generous clear space between the drawings. Preserve all twelve beats: idle twice, four alternating walking poses, sword wind-up, sword swing contact, follow-through, knees buckling, collapse, lying flat and still. The sword makes contact in the eighth drawing.

Fill every unoccupied pixel with flat solid chroma-key magenta RGB(255,0,255), #FF00FF. No shadow on the background. No marks, grid lines, borders, text, labels or numerals. Keep the hair, cape, tunic, legs, blade and every part of each pose inside its own column.
```

## [hero-turnaround.png](hero-turnaround.png)

Generated 2026-12-03.

### First generation · uses the first south-facing sheet as its character reference

```text
Create a five-direction idle turnaround sprite sheet of the same original chibi adventurer in the reference image. The FIRST, leftmost character in the reference is the identity and pose model. Match the upturned chestnut forelock, hair mass, face, teal belted tunic, short apricot cape with round gold clasp, brown boots, and short silver sword with ochre guard. The five drawings must read as the same person rotating on one spot, with identical head size, proportions, clothes, palette, outline weight and standing posture. Use the same hand-drawn, moderate-resolution pixel art, tiny controlled clusters of flat bright pastels and a single dark plum pixel of outline. Keep the same elevated three-quarter camera and quiet lighting on the character.

One horizontal row of exactly five idle sprites, evenly spaced in an invisible five-column grid. Draw five successive 45-degree turns from south through screen right to north:
1. SOUTH, straight toward the viewer. Two eyes visible, cape clasp in front.
2. SOUTH-EAST, three-quarter FRONT view facing down and right. Both eyes can be seen, the far one narrower; we see the front tunic and part of the cape.
3. EAST, exact right-facing PROFILE. A single eye and the nose point directly right; show the side of the boots.
4. NORTH-EAST, three-quarter BACK view facing UP and right. The back of the head and cape dominate. Only the right-facing cheek edge is visible.
5. NORTH, straight away. Back of head and full back of cape, both boot heels, no facial features.
The sword belongs in the character’s right hand across all angles. Draw it lowered at rest. Keep the same crown height and sole baseline for all five drawings.

Compose on a 1920 by 820 wide canvas, with identical cell widths and sprite centers at 10%, 30%, 50%, 70%, 90% of full width; leave clear space around every complete silhouette. The entire background is flat opaque uniform magenta #FF00FF, exact RGB 255 0 255. No cast or contact shadow on the key color. No extra pose, captions, letters, numbers, labels, borders or grid lines.
```

### Saved generation · uses the first turnaround as its reference

```text
Re-export the reference as a clean original five-direction pixel art sprite sheet. Keep the five individual drawings, their size, palette, action and model exactly as shown. Preserve their order: south, south-east, east, north-east, north. The same chestnut-haired adventurer wears a teal tunic and short apricot cape and holds the short sword in the right hand. Preserve the elevated three-quarter camera, the crisp one-pixel dark outline at art scale and restrained pastel shading.

The output needs a width divisible by five for equal integer-width cells. Use an exact 1920 × 819 pixel landscape canvas, containing five equal 384 × 819 invisible cells. Put the center of each character at x = 192, 576, 960, 1344 and 1728 respectively on one common standing baseline. Keep the whole sword and body fully visible inside their own cell. Fill every pixel outside the characters with uniform opaque pure magenta, hex #FF00FF, RGB 255 0 255, completely flat. No shading or shadow on the background, grid lines, labels, letters, or additional elements.
```

## [tiles-meadow.png](tiles-meadow.png)

Generated 2026-12-03.

### First generation

```text
Generate a single original game terrain tile sheet as a RAW PNG. Asset type: an atlas for a cute chibi fantasy 2D action RPG. Top-down 3/4 view for the obstacle; orthographic plan view for the floors. Hand-drawn pixel art at moderate resolution (not 8-bit retro), soft bright pastel palette, 1px dark outline on the obstacle and selective contour details; use crisp pixel clusters. The EXACT external image aspect is 4:1, with four square cells side by side in one row. Each cell has width equal to the full canvas height. The first 75% of the canvas is three distinct, square, full-bleed floor variants. Each fills its entire assigned square from edge to edge. Make the outermost pixel row and column of all three floors the identical base color, with surface texture softly returning to that shared color near the edges. This makes the three tiles tile seamlessly vertically and horizontally in every combination. No tiles divided by visible lines, outlines or texture seams. Restrict local texture variation to the tile interiors. The last 25% of the canvas is one square containing one centered, chunky readable obstacle, separated by comfortable open space from its four boundaries, on perfectly flat solid chroma MAGENTA #FF00FF. All negative space in that last square is pure #FF00FF, with no texture, color shift, shading, glow, transition or cast shadow. The floor to magenta transition is a hard vertical cut at exactly 75% of the image width. MAGENTA appears only in the obstacle's cell. No gutters, margins, exterior frame, padding, text, labels, grid lines, watermark or extra objects. Every item stays in its own cell. Atlas content touches the external image edges as specified. No reference to any existing game or franchise.
Theme: sunny meadow, with a common pastel spring green edge color. Left cell short fine grass, second cell grass with a subdued buff dirt patch fully inside the cell, third cell grass with slightly denser tiny tufts and flecks of earth. Keep the floors quiet and cohesive. Right cell a single rounded moss-capped grey boulder with a few short strands of grass attached tightly to its base; the whole outer contour is crisply isolated on the chroma magenta.
```

### Saved generation

```text
Canvas size requirement: 3072 pixels wide by 768 pixels high, native 4:1 aspect ratio. Four touching 768×768 square cells, in one row. Only a single row. Take the square cell geometry as the main constraint; if exact dimensions are unavailable use a different true 4:1 size such as 2048×512. The cells must be square, never squeezed vertically or horizontally.
Generate a single original game terrain tile sheet as a RAW PNG. Asset type: an atlas for a cute chibi fantasy 2D action RPG. Top-down 3/4 view for the obstacle; orthographic plan view for the floors. Hand-drawn pixel art at moderate resolution (not 8-bit retro), soft bright pastel palette, 1px dark outline on the obstacle and selective contour details; use crisp pixel clusters. The EXACT external image aspect is 4:1, with four square cells side by side in one row. Each cell has width equal to the full canvas height. The first 75% of the canvas is three distinct, square, full-bleed floor variants. Each fills its entire assigned square from edge to edge. Make the outermost pixel row and column of all three floors the identical base color, with surface texture softly returning to that shared color near the edges. This makes the three tiles tile seamlessly vertically and horizontally in every combination. No tiles divided by visible lines, outlines or texture seams. Restrict local texture variation to the tile interiors. The last 25% of the canvas is one square containing one centered, chunky readable obstacle, separated by comfortable open space from its four boundaries, on perfectly flat solid chroma MAGENTA #FF00FF. All negative space in that last square is pure #FF00FF, with no texture, color shift, shading, glow, transition or cast shadow. The floor to magenta transition is a hard vertical cut at exactly 75% of the image width. MAGENTA appears only in the obstacle's cell. No gutters, margins, exterior frame, padding, text, labels, grid lines, watermark or extra objects. Every item stays in its own cell. Atlas content touches the external image edges as specified. No reference to any existing game or franchise.
Theme: sunny meadow, with a common pastel spring green edge color. Left cell short fine grass, second cell grass with a subdued buff dirt patch fully inside the cell, third cell grass with slightly denser tiny tufts and flecks of earth. Keep the floors quiet and cohesive. Right cell a single rounded moss-capped grey boulder with a few short strands of grass attached tightly to its base; the whole outer contour is crisply isolated on the chroma magenta.
```

## [tiles-mine.png](tiles-mine.png)

Generated 2026-12-03.

### First generation

```text
Generate a single original game terrain tile sheet as a RAW PNG. Asset type: an atlas for a cute chibi fantasy 2D action RPG. Top-down 3/4 view for the obstacle; orthographic plan view for the floors. Hand-drawn pixel art at moderate resolution (not 8-bit retro), soft bright pastel palette, 1px dark outline on the obstacle and selective contour details; use crisp pixel clusters. The EXACT external image aspect is 4:1, with four square cells side by side in one row. Each cell has width equal to the full canvas height. The first 75% of the canvas is three distinct, square, full-bleed floor variants. Each fills its entire assigned square from edge to edge. Make the outermost pixel row and column of all three floors the identical base color, with surface texture softly returning to that shared color near the edges. This makes the three tiles tile seamlessly vertically and horizontally in every combination. No tiles divided by visible lines, outlines or texture seams. Restrict local texture variation to the tile interiors. The last 25% of the canvas is one square containing one centered, chunky readable obstacle, separated by comfortable open space from its four boundaries, on perfectly flat solid chroma MAGENTA #FF00FF. All negative space in that last square is pure #FF00FF, with no texture, color shift, shading, glow, transition or cast shadow. The floor to magenta transition is a hard vertical cut at exactly 75% of the image width. MAGENTA appears only in the obstacle's cell. No gutters, margins, exterior frame, padding, text, labels, grid lines, watermark or extra objects. Every item stays in its own cell. Atlas content touches the external image edges as specified. No reference to any existing game or franchise.
Theme: abandoned mine, with a common muted warm taupe edge color. Left cell hard-packed rocky dirt with tiny pebbles, second cell dusty rock and a few flat stone chips, third cell dirt with a short weathered wooden plank embedded flush in the ground and fully inside the cell. Keep the floors quiet and cohesive. Right cell a single chunky wooden mine-support pillar with squared timbers and a modest stone foot; the whole outer contour is crisply isolated on the chroma magenta.
```

### Saved generation

```text
Canvas size requirement: 3072 pixels wide by 768 pixels high, native 4:1 aspect ratio. Four touching 768×768 square cells, in one row. Only a single row. Take the square cell geometry as the main constraint; if exact dimensions are unavailable use a different true 4:1 size such as 2048×512. The cells must be square, never squeezed vertically or horizontally.
Generate a single original game terrain tile sheet as a RAW PNG. Asset type: an atlas for a cute chibi fantasy 2D action RPG. Top-down 3/4 view for the obstacle; orthographic plan view for the floors. Hand-drawn pixel art at moderate resolution (not 8-bit retro), soft bright pastel palette, 1px dark outline on the obstacle and selective contour details; use crisp pixel clusters. The EXACT external image aspect is 4:1, with four square cells side by side in one row. Each cell has width equal to the full canvas height. The first 75% of the canvas is three distinct, square, full-bleed floor variants. Each fills its entire assigned square from edge to edge. Make the outermost pixel row and column of all three floors the identical base color, with surface texture softly returning to that shared color near the edges. This makes the three tiles tile seamlessly vertically and horizontally in every combination. No tiles divided by visible lines, outlines or texture seams. Restrict local texture variation to the tile interiors. The last 25% of the canvas is one square containing one centered, chunky readable obstacle, separated by comfortable open space from its four boundaries, on perfectly flat solid chroma MAGENTA #FF00FF. All negative space in that last square is pure #FF00FF, with no texture, color shift, shading, glow, transition or cast shadow. The floor to magenta transition is a hard vertical cut at exactly 75% of the image width. MAGENTA appears only in the obstacle's cell. No gutters, margins, exterior frame, padding, text, labels, grid lines, watermark or extra objects. Every item stays in its own cell. Atlas content touches the external image edges as specified. No reference to any existing game or franchise.
Theme: abandoned mine, with a common muted warm taupe edge color. Left cell hard-packed rocky dirt with tiny pebbles, second cell dusty rock and a few flat stone chips, third cell dirt with a short weathered wooden plank embedded flush in the ground and fully inside the cell. Keep the floors quiet and cohesive. Right cell a single chunky wooden mine-support pillar with squared timbers and a modest stone foot; the whole outer contour is crisply isolated on the chroma magenta.
```

## [tiles-temple.png](tiles-temple.png)

Generated 2026-12-03.

### First generation

```text
Generate a single original game terrain tile sheet as a RAW PNG. Asset type: an atlas for a cute chibi fantasy 2D action RPG. Top-down 3/4 view for the obstacle; orthographic plan view for the floors. Hand-drawn pixel art at moderate resolution (not 8-bit retro), soft bright pastel palette, 1px dark outline on the obstacle and selective contour details; use crisp pixel clusters. The EXACT external image aspect is 4:1, with four square cells side by side in one row. Each cell has width equal to the full canvas height. The first 75% of the canvas is three distinct, square, full-bleed floor variants. Each fills its entire assigned square from edge to edge. Make the outermost pixel row and column of all three floors the identical base color, with surface texture softly returning to that shared color near the edges. This makes the three tiles tile seamlessly vertically and horizontally in every combination. No tiles divided by visible lines, outlines or texture seams. Restrict local texture variation to the tile interiors. The last 25% of the canvas is one square containing one centered, chunky readable obstacle, separated by comfortable open space from its four boundaries, on perfectly flat solid chroma MAGENTA #FF00FF. All negative space in that last square is pure #FF00FF, with no texture, color shift, shading, glow, transition or cast shadow. The floor to magenta transition is a hard vertical cut at exactly 75% of the image width. MAGENTA appears only in the obstacle's cell. No gutters, margins, exterior frame, padding, text, labels, grid lines, watermark or extra objects. Every item stays in its own cell. Atlas content touches the external image edges as specified. No reference to any existing game or franchise.
Theme: sunken temple, with a common cool light teal-grey edge color. Left cell worn wet stone with small engraved seams, second cell wet stone with a small shallow turquoise puddle, third cell wet stone with shallow clear water between worn inset flagstones. Keep the floors quiet and cohesive. Right cell a single squat chipped temple pillar with a stepped base, restrained aquatic patina, and a top plane visible; the whole outer contour is crisply isolated on the chroma magenta.
```

### Second generation · reference for the floor edge edit

```text
Canvas size requirement: 3072 pixels wide by 768 pixels high, native 4:1 aspect ratio. Four touching 768×768 square cells, in one row. Only a single row. Take the square cell geometry as the main constraint; if exact dimensions are unavailable use a different true 4:1 size such as 2048×512. The cells must be square, never squeezed vertically or horizontally.
Generate a single original game terrain tile sheet as a RAW PNG. Asset type: an atlas for a cute chibi fantasy 2D action RPG. Top-down 3/4 view for the obstacle; orthographic plan view for the floors. Hand-drawn pixel art at moderate resolution (not 8-bit retro), soft bright pastel palette, 1px dark outline on the obstacle and selective contour details; use crisp pixel clusters. The EXACT external image aspect is 4:1, with four square cells side by side in one row. Each cell has width equal to the full canvas height. The first 75% of the canvas is three distinct, square, full-bleed floor variants. Each fills its entire assigned square from edge to edge. Make the outermost pixel row and column of all three floors the identical base color, with surface texture softly returning to that shared color near the edges. This makes the three tiles tile seamlessly vertically and horizontally in every combination. No tiles divided by visible lines, outlines or texture seams. Restrict local texture variation to the tile interiors. The last 25% of the canvas is one square containing one centered, chunky readable obstacle, separated by comfortable open space from its four boundaries, on perfectly flat solid chroma MAGENTA #FF00FF. All negative space in that last square is pure #FF00FF, with no texture, color shift, shading, glow, transition or cast shadow. The floor to magenta transition is a hard vertical cut at exactly 75% of the image width. MAGENTA appears only in the obstacle's cell. No gutters, margins, exterior frame, padding, text, labels, grid lines, watermark or extra objects. Every item stays in its own cell. Atlas content touches the external image edges as specified. No reference to any existing game or franchise.
Theme: sunken temple, with a common cool light teal-grey edge color. Left cell worn wet stone with small engraved seams, second cell wet stone with a small shallow turquoise puddle, third cell wet stone with shallow clear water between worn inset flagstones. Keep the floors quiet and cohesive. Right cell a single squat chipped temple pillar with a stepped base, restrained aquatic patina, and a top plane visible; the whole outer contour is crisply isolated on the chroma magenta.
```

### Saved generation · floor edge edit

```text
Perform a very small precision edit to the attached 2172×724 PNG. It is the original reference and the only input. Preserve its 2172×724 canvas and placement of the three wet temple floor variants and the isolated stone pillar exactly. Correct only the one-pixel purple fringe at the vertical boundary between the floor and the pillar's chroma background. Pixel coordinates are zero based: the first 1629 columns, x=0 through x=1628, must be fully temple floor color. Specifically, x=1628 should be the same quiet teal-grey hue as the adjoining floor and the other floor tile edges, all the way from the top to the bottom. Start the solid #FF00FF magenta field at x=1629, with a ruler-straight, hard, pixel-sharp transition. If an edge pixel must be blended, keep that one transition pixel in the fourth tile at x=1629 and keep x=1628 untouched by all purple and pink. Do not add a green line or floor strip into the pillar cell, an outline at the seam, any padding or gutters, shadows, typography, or labels. Preserve existing internal floor-edge colors and the hand-drawn teal tile, shallow water, and pillar art; no changes to the rest of the image.
```
