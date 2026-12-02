# Image generation prompts

All dates use the Asia/Taipei time zone. Each raw PNG is a copy of the built-in image tool’s saved generation.

The actor manifests describe slicing adjustments. The pipeline removes the magenta background, crops each row to the union of its poses, resizes and binarizes alpha, quantizes to the fixed 32 colors, adds a 1px plum outline and packs the atlases. The colors in `palette.json` come from `art-prototype/out/palette.png` at prototype commit `1e294b0`.

## [rat-sheet.png](raw/rat-sheet.png)

Generated 2026-12-03.

Selected the single generation for its consistent design and all 24 poses. Both original rows are used, with south on top and north below. The original recording is in prototype commit `1e294b0`.

### Saved generation

```text
Create an original game animation sprite sheet of a small passive meadow creature called a grass rat. It is a round, cute chibi fantasy mouse with pale green-beige fur and a leafy tuft on its head. Use a top-down three-quarter view suitable for a 2D action RPG, hand-drawn moderate-resolution pixel art, a soft bright pastel palette, and a crisp one-pixel dark outline. Preserve the creature's design, scale, colors, proportions, and tuft in all cells, with changes limited to the animation pose and viewing direction.

The canvas is a wide rectangle, exactly TWELVE columns by TWO rows, with exactly TWENTY-FOUR drawings, one isolated sprite per cell. Each row has precisely 12 sprites. The cells have equal size and perfectly regular horizontal centers at 1/24, 3/24, 5/24, ... 23/24 of canvas width and vertical centers at 1/4 and 3/4 of canvas height. The two rows share the same column centers. Use one uniform cell pitch from edge to edge, no extra external margin or special gaps between motions. Keep every pose within its own cell, with generous magenta padding around all sprites, including the tails, and room for full attack and flattened collapse silhouettes. A collapsed sprite stays centered horizontally in its cell.

Top row: the grass rat faces toward the viewer, looking down-screen, and the face is visible. Bottom row: the same grass rat faces fully away, looking up-screen, and only the back, ears, tuft and tail are visible. Apply the following identical left-to-right animation order independently to both rows: column 1 idle neutral, column 2 idle breathing, column 3 walk step 1, column 4 walk step 2, column 5 walk step 3, column 6 walk step 4, column 7 attack windup, column 8 bite lands as the creature lunges in its facing direction, column 9 attack recovery, column 10 death collapse begins, column 11 death lying flattened, column 12 death final flattened pose. All 24 cells contain a visible creature.

Background is perfectly flat solid pure MAGENTA (#FF00FF), edge to edge, including all clear space between and around sprites. No text, no labels, no numerals, no visible grid lines, no panel borders, no background shading or gradients, no ground, no shadows on the background, no motion streaks, no objects or particles. Count twelve poses left to right in each of the two rows.
```

## [hero-south.png](raw/hero-south.png)

Generated 2026-12-03.

Selected the spacing edit because all 12 silhouettes fit within the strip. It supplies all south-facing poses. The original recording is in prototype commit `1e294b0`.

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

## [hero-turnaround.png](raw/hero-turnaround.png)

Generated 2026-12-03.

Selected the re-export with five equal cells. It supplied the view and equipment reference for the additional hero strips below. The original recording is in prototype commit `1e294b0`.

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

## [hero-south-east.png](raw/hero-south-east.png)

Generated 2026-12-03 with the built-in image tool, using hero-south and hero-turnaround as references. Selected the single generation for the front three-quarter view. Moved cut 8 to x=1453 in the manifest to retain the contact sword tip.

### Saved generation

```text
Identity-preserving production animation sheet. The first reference is the approved character's twelve south-facing poses, the second reference is its approved five-view turnaround. Redraw all twelve distinct poses as seen facing south-east, toward the viewer and toward the right as in column TWO of the turnaround, three-quarter frontal view with both eyes visible throughout. Keep this one identical original little adventurer's tousled chestnut hair and upturned forelock, teal belted tunic, apricot cape, brown boots and short blade, chibi proportions, plum outline, soft pixel-art shading. The angle stays fixed even through attack and collapse. Use ONE horizontal row of exactly 12 cels on a wide 3:1 canvas. Twelve equal-width invisible columns across the entire canvas, character pelvis horizontally centered in each cell. Make sprites small enough that the extended sword and fallen silhouette remain completely within their own cell, with wide clear margin on both sides and common ground baseline. From left to right show idle rest, breathing, walk left leads, passing step, right leads, opposite passing step, wind-up, clear sword contact, follow-through, knees buckle, falls over, lying flat. Boots visibly alternate for walking. Pure flat key magenta #FF00FF everywhere behind the sprites. Clear air between items. No floor, shadow, letters, labels, rules, borders, panels or typography.
```

## [hero-east.png](raw/hero-east.png)

Generated 2026-12-03 with the built-in image tool, using hero-south and hero-turnaround as references. Selected the single generation for the profile view. Moved cuts 10 and 11 to x=1790 and x=1964 in the manifest to retain both fallen poses.

### Saved generation

```text
Identity-preserving production animation sheet. The first reference is the approved character's twelve south-facing poses, the second reference is its approved five-view turnaround. Redraw all twelve distinct poses as seen facing due east, strictly side-on facing the right as in column THREE of the turnaround, only one eye visible and nose pointing right throughout. Keep this one identical original little adventurer's tousled chestnut hair and upturned forelock, teal belted tunic, apricot cape, brown boots and short blade, chibi proportions, plum outline, soft pixel-art shading. The angle stays fixed even through attack and collapse. Use ONE horizontal row of exactly 12 cels on a wide 3:1 canvas. Twelve equal-width invisible columns across the entire canvas, character pelvis horizontally centered in each cell. Make sprites small enough that the extended sword and fallen silhouette remain completely within their own cell, with wide clear margin on both sides and common ground baseline. From left to right show idle rest, breathing, walk left leads, passing step, right leads, opposite passing step, wind-up, clear sword contact, follow-through, knees buckle, falls over, lying flat. Boots visibly alternate for walking. Pure flat key magenta #FF00FF everywhere behind the sprites. Clear air between items. No floor, shadow, letters, labels, rules, borders, panels or typography.
```

## [hero-north-east.png](raw/hero-north-east.png)

Generated 2026-12-03 with the built-in image tool, using hero-south and hero-turnaround as references. Selected the single generation for the back three-quarter view. Moved cuts 10 and 11 to x=1805 and x=1987 in the manifest to retain both fallen poses.

### Saved generation

```text
Identity-preserving production animation sheet. The first reference is the approved character's twelve south-facing poses, the second reference is its approved five-view turnaround. Redraw all twelve distinct poses as seen facing north-east, away from the viewer toward the upper right as in column FOUR of the turnaround, three-quarter back, face hidden, cape and right ear visible throughout. Keep this one identical original little adventurer's tousled chestnut hair and upturned forelock, teal belted tunic, apricot cape, brown boots and short blade, chibi proportions, plum outline, soft pixel-art shading. The angle stays fixed even through attack and collapse. Use ONE horizontal row of exactly 12 cels on a wide 3:1 canvas. Twelve equal-width invisible columns across the entire canvas, character pelvis horizontally centered in each cell. Make sprites small enough that the extended sword and fallen silhouette remain completely within their own cell, with wide clear margin on both sides and common ground baseline. From left to right show idle rest, breathing, walk left leads, passing step, right leads, opposite passing step, wind-up, clear sword contact, follow-through, knees buckle, falls over, lying flat. Boots visibly alternate for walking. Pure flat key magenta #FF00FF everywhere behind the sprites. Clear air between items. No floor, shadow, letters, labels, rules, borders, panels or typography.
```

## [hero-north.png](raw/hero-north.png)

Generated 2026-12-03 with the built-in image tool, using hero-south and hero-turnaround as references. Selected the single generation for the back view. All cuts use the 12-column grid.

### Saved generation

```text
Identity-preserving production animation sheet. The first reference is the approved character's twelve south-facing poses, the second reference is its approved five-view turnaround. Redraw all twelve distinct poses as seen facing due north, completely away from the viewer as in column FIVE of the turnaround, back view, no face visible, full back of hair and cape throughout. Keep this one identical original little adventurer's tousled chestnut hair and upturned forelock, teal belted tunic, apricot cape, brown boots and short blade, chibi proportions, plum outline, soft pixel-art shading. The angle stays fixed even through attack and collapse. Use ONE horizontal row of exactly 12 cels on a wide 3:1 canvas. Twelve equal-width invisible columns across the entire canvas, character pelvis horizontally centered in each cell. Make sprites small enough that the extended sword and fallen silhouette remain completely within their own cell, with wide clear margin on both sides and common ground baseline. From left to right show idle rest, breathing, walk left leads, passing step, right leads, opposite passing step, wind-up, clear sword contact, follow-through, knees buckle, falls over, lying flat. Boots visibly alternate for walking. Pure flat key magenta #FF00FF everywhere behind the sprites. Clear air between items. No floor, shadow, letters, labels, rules, borders, panels or typography.
```
