# Image generation prompts

All dates use the Asia/Taipei time zone. Raw images come from the built-in image tool. The entries below describe the selected crops and color grades.

Sound effect credits are in the [Kenney audio provenance](../audio/PROVENANCE.md).

The actor manifests describe slicing adjustments. The pipeline removes the magenta background, crops each row to the union of its poses, resizes and binarizes alpha, quantizes to the fixed 32 colors, adds a 1px plum outline and packs the atlases. The colors in `palette.json` come from `art-prototype/out/palette.png` at prototype commit `1e294b0`.

## [one-hand-sword](appearance-src/one-hand-sword.json)

Hand-authored 2026-12-03 for the paper-doll tracer. Eight pre-drawn angles of one short sword, grip at the cell center. Palette colors are the brown grip `#8C6454`, ochre guard `#E27E59`, and pale blade `#E0D9A1`. The build adds the shared 1 px `#220B20` outline. The game does not rotate these frames.

## [tide-guard-sheet.png](raw/tide-guard-sheet.png)

Generated 2026-12-03.

Selected the first generation for its low finned helm, visible sword and shell buckler, and completed collapse in each direction. Stored the original PNG. The manifest moves the south cut before the second collapse and the north cut before the final collapse into the adjacent magenta gutters. The pipeline builds 52px frames.

### Saved generation

```text
Create a professional, fully original 2D sprite sheet for a top-down three-quarter fantasy action RPG. Hand-drawn mid-resolution pixel art, deliberate hard pixel clusters, a crisp 1px dark plum outline, a playful chibi silhouette with coherent visible anatomy. Use only small clusters of shadow and highlight, with firm edges and high contrast at thumbnail size. Absolutely flat solid pure MAGENTA #FF00FF everywhere behind the sprites. Exactly twelve equal columns and exactly two equal rows with exactly 24 isolated full-body figures, no blank cells. Top row: south-facing, body and face visible. Bottom row: north-facing, feet and back of the head and shoulders visible, never show the face. The rows share identical column centers, at the odd multiples of 1/24 of sheet width, and row centers are 1/4 and 3/4 of sheet height. Even pitch edge to edge, no external margin or special gaps at action boundaries. Center each pose with very generous magenta gutters, keep everything including weapon tips inside its own cell with the feet at a common baseline for standing poses. No written labels, visible dividers, text, floor, cast shadow, arrows, sparks, slash arcs, or decorative particles. Maintain the same design, anatomy, illumination and scale in every frame. Each row repeats the same 12 named animation beats in the exact following order:
C1 standing at rest; C2 chest breathing and buckler up a pixel; C3 left leg stepping out; C4 passing pose on one foot; C5 right leg stepping out; C6 passing pose on other foot; C7 curl the sword beside hip preparing the attack; C8 sword visibly reaches forward and makes contact, body leans into the thrust, with the blade foreshortened to stay in its cell; C9 recover upright and retract sword; C10 lose balance and bend a knee; C11 tip down onto shoulder; C12 final clearly prone fully colored body with shield overlapping the torso. Show the backside design only for the north-facing row and make the sword thrust up-screen in that row.
Character is a squat, broad-shouldered tide guard in a reclaimed drowned temple. An original amphibious sentry with a semicircular clam-shell buckler strapped to its left forearm, short narrow chipped coral-colored sword wielded in the right hand, stubby olive webbed feet, and a low rounded shell helm with two flared fins and a small angular slit. Tamper-free coherent anatomy with just two arms and legs. Bronze and muted salmon plates, olive-gray skin, pale ivory accents on the shell buckler, dark raisin outline, dark warm undersides. Shape reads as a low shield-and-sword skirmisher. No breastplate cape, no flag, no wand. Make both equipped objects visible in the front row, and draw the shield's rim and sword poking around either side in the back row.
```

## [temple-priest-sheet.png](raw/temple-priest-sheet.png)

Generated 2026-12-03.

Selected the first generation for its slender forked hood, visible lantern staff and distinct two-direction casting poses. Stored the original PNG. The manifest adjusts six cuts to follow each row’s magenta gutters around the attack and collapse poses. The pipeline builds 60px frames.

### Saved generation

```text
Create a professional, fully original 2D sprite sheet for a top-down three-quarter fantasy action RPG. Hand-drawn mid-resolution pixel art, deliberate hard pixel clusters, a crisp 1px dark plum outline, a playful chibi silhouette with coherent visible anatomy. Use only small clusters of shadow and highlight, with firm edges and high contrast at thumbnail size. Absolutely flat solid pure MAGENTA #FF00FF everywhere behind the sprites. Exactly twelve equal columns and exactly two equal rows with exactly 24 isolated full-body figures, no blank cells. Top row: south-facing, body and face visible. Bottom row: north-facing, feet and back of the head and shoulders visible, never show the face. The rows share identical column centers, at the odd multiples of 1/24 of sheet width, and row centers are 1/4 and 3/4 of sheet height. Even pitch edge to edge, no external margin or special gaps at action boundaries. Center each pose with very generous magenta gutters, keep everything including weapon tips inside its own cell with the feet at a common baseline for standing poses. No written labels, visible dividers, text, floor, cast shadow, arrows, sparks, slash arcs, or decorative particles. Maintain the same design, anatomy, illumination and scale in every frame. Each row repeats the same 12 named animation beats in the exact following order:
C1 standing at rest holding staff; C2 breath lifts shoulders and tilts the lantern staff; C3 left leg steps out under hem; C4 passing pose on one foot; C5 right leg steps out under hem; C6 passing pose on other foot; C7 windup drawing the staff up and back beside hood with a free hand bracing; C8 set both feet wide, sharply aim the staff directly into the facing direction at release with no beam or effects; C9 ease the staff back toward chest; C10 hunch and buckle knees; C11 fall to side; C12 final clearly fallen fully colored body with its staff overlapping the torso. Show back of hood at all times for bottom row and aim the staff up-screen in that row.
Character is a small original sea-temple spellcaster with a tall split-point kelp hood, slender shoulders, tapering vestments with trailing hem band, and a crooked long staff capped with a simple round ivory cage holding a tiny golden light. A tiny pair of flat ivory eyes in deep hood shadow, no skull face. Back has a stitched long pale chevron patch. Pale muted sage-green hood and fabric (#72805B to #BDC484), almost-black aubergine shadows, ivory highlights, ochre staff. Make the ears into the clear shape of the double hood tips, the body into one narrow robe, and the staff an obvious curved upright line. Readable as a tall slim staff silhouette even at small game resolution. No heavy armor, shield, or sword. Do not draw magic outside the sprite.
```

## [temple-gatekeeper-sheet.png](raw/temple-gatekeeper-sheet.png)

Generated 2026-12-03.

Selected the second generation. The first draft’s fallen gauntlets reached the right canvas edge. The edit retains the carved sandstone silhouette and moves the complete silhouettes inside the equal grid. Stored the edited PNG. The pipeline uses the unadjusted grid and builds 96px frames.

### First generation · reference for the spacing edit

```text
Create a professional, fully original 2D sprite sheet for a top-down three-quarter fantasy action RPG. Hand-drawn mid-resolution pixel art, deliberate hard pixel clusters, a crisp 1px dark plum outline, a playful chibi silhouette with coherent visible anatomy. Use only small clusters of shadow and highlight, with firm edges and high contrast at thumbnail size. Absolutely flat solid pure MAGENTA #FF00FF everywhere behind the sprites. Exactly twelve equal columns and exactly two equal rows with exactly 24 isolated full-body figures, no blank cells. Top row: south-facing, body and face visible. Bottom row: north-facing, feet and back of the head and shoulders visible, never show the face. The rows share identical column centers, at the odd multiples of 1/24 of sheet width, and row centers are 1/4 and 3/4 of sheet height. Even pitch edge to edge, no external margin or special gaps at action boundaries. Center each pose with very generous magenta gutters, keep everything including weapon tips inside its own cell with the feet at a common baseline for standing poses. No written labels, visible dividers, text, floor, cast shadow, arrows, sparks, slash arcs, or decorative particles. Maintain the same design, anatomy, illumination and scale in every frame. Each row repeats the same 12 named animation beats in the exact following order:
C1 broad defensive stance; C2 inhale and drop both shoulders slightly; C3 left foot strides; C4 left foot bearing weight with right leg passing; C5 right foot strides; C6 right foot bearing weight with left leg passing; C7 windup lean back with heavy jaws parted and gather forearms inwards near the chest; C8 lunge and sweep one broad forearm across the front with the other arm curled, leaning into the impact with fixed feet, no effects; C9 retract the arm and brace; C10 buckle both knees and drop heavy arms; C11 crumple shoulder first; C12 final wide fallen body with limbs close to torso, clearly down and fully colored. Maintain the same back-facing torso in the north-facing row and indicate an up-screen lunge on contact; only the back plates, collar, dorsal stone notch and heels, never the eyes or jaw from behind.
Character is an original immense chibi living masonry gate sentinel made from weathered drowned sandstone and old coral. Gorilla-like weight and broad hunched torso, two extremely heavy chiseled gauntlet fists with rectangular ring bands, very short thick braced legs, a flat angular wedge-shaped head partly recessed into two huge rounded shoulders and crowned with a scalloped ivory stone plate. Distinctive arched weathered carved gate around its broad collar, amber eyes in deep horizontal face slit, chipped square terracotta blocks and small persistent patches of olive moss. Visible back has an unmistakable central chiseled keystone and colonnade grooves, no skull motifs. Full-body shape feels like a walking gate with large square forearms, wide even stance and a low head. Warm clay/rust and muted limestone colors, dark plum crevices, restricted earthy olive moss. No detachable weapons, antlers or wings. Contain every limb in every cell, no separate debris.
```

### Saved generation · spacing edit of the first generation

```text
Use the supplied generated sprite sheet as the only visual reference, and redraw it as a corrected production sprite sheet. Keep the same two dozen poses, their order, identical character with arched rib cage, near-plum contours, olive moss, ochre tan chiseled plates and chunky massive fists, top-down front and back rows, rising attack and fallen end. Correct only the packing defect: the two full-body fallen end poses (far right) currently touch the edge. Redraw every pose uniformly 20% smaller within its cell without changing the number of columns, aspect of the canvas, pose order or feet alignment. Each pose including the first and last must have a generous band of empty magenta space completely surrounding it, at least 10% cell width inset on the left and right; the first and last cell have the same width as the others. Exactly 12 columns by 2 rows, centered uniformly in each equal cell of a wide rectangle. The final fallen bodies must be completely visible including their whole gauntlet and outer outline. Flat uniform pure magenta #FF00FF, no ground, panel lines, effects, or written labels.
```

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

## Unarmed novice body

Generated 2026-12-03 with ImageGen for the paper-doll tracer, replacing the armed hero strips. The five direction sheets and the sitting strip show the same chestnut-haired novice in a teal tunic, apricot cape and brown boots, with empty hands and no headgear. Standing sheets are twelve beats in order: two idles, four walks, attack wind-up, contact, recovery, then three collapse frames. South, south-east and east face those directions. North faces away. North-east is the back three-quarter view; its raised-fist attack and the last three fallen frames are the pass to rework if the angle drifts. The sitting strip is the same five directions seated, hands on the knees.

Each standing generation was a JPEG on flat #FF00FF. Near-magenta pixels were keyed, each separated pose was centered in an equal cell, and the result was stored as the sheet named below. The sitting figures were keyed, scaled with Lanczos3, and centered into the 270×54 transparent strip, two pixels under the boots. `hero.json` uses the equal grid and no manual cuts. [hero-turnaround.png](raw/hero-turnaround.png) is the earlier armed reference and is not packed into the atlas.

Sheets: [hero-south.png](raw/hero-south.png), [hero-south-east.png](raw/hero-south-east.png), [hero-east.png](raw/hero-east.png), [hero-north-east.png](raw/hero-north-east.png), [hero-north.png](raw/hero-north.png), [hero-sitting.png](raw/hero-sitting.png).

### Saved generation

```text
Identity-preserving production animation sheet of this original chibi adventurer. Keep the tousled chestnut hair with one upturned forelock, sea-glass teal belted tunic, short apricot cape, brown boots, chibi proportions, and a crisp dark plum outline. Remove the sword, scabbard, shield, and any hat. Both hands stay empty: a closed fist at the hip while idle or walking, and that same fist for the attack wind-up, contact, and recovery. One horizontal row of exactly twelve full-body sprites in equal cells, generous flat magenta #FF00FF gutters, one shared ground baseline. From left to right: idle, breathing, four walking steps, wind-up, contact, follow-through, knees buckling, falling, and lying flat. No shadow, grid, text, or borders. Draw a separate sheet for south, south-east, east, north-east, and north. The sitting strip is exactly five seated views of the same unarmed adventurer, hands on the knees, in that same direction order.
```

## [thorn-bee.png](raw/thorn-bee.png)

Generated 2026-12-03.

Selected the original for its teardrop wings and segmented thorn abdomen. The sheet provides all 24 poses at 2172×724. Both rows use cuts at x=918 and 1798 to keep the wide fifth pose and adjacent silhouettes intact. Built at 42 px.

ImageGen saved `$CODEX_HOME/generated_images/01a237ce-39d5-7502-942f-3bd943a812da/exec-a653651b-b40e-4eb9-862f-541e780effac.png`.

```text
Use case: stylized-concept. Original pixel-art monster animation sprite sheet for a small fantasy action role-playing game, drawn from a slightly elevated three-quarter gameplay camera. A squat airborne thorn bee made of warm amber chitin with a dark pointed pinecone-shaped abdomen, two large pale teardrop veined wings, paired tiny curled antennae and thorn-like rear stinger. Front has two dark oval eyes flanking a pale wedge face; rear has one broad segmented thorn shield. Clean tightly clustered pixel-art contour outlines, six to nine colors, large readable shapes designed to reduce to a 32–64 pixel sprite. Movement wing pairs alternately raised, lowered, half-open and spread. At attack contact thrust the abdomen thorn forward and tuck wings with body fully extended. Keep the large petal wing silhouette recognizable in both rows. Compose a wide landscape EXACT 12 columns by 2 rows, one isolated complete pose per equal-width cell, precisely 24 poses total, every cell filled. Two full-width rows, perfectly aligned column centers and evenly spaced. Top row SOUTH toward viewer, clearly shows face and front. Bottom row NORTH away from viewer, clearly shows back with no face. Both rows show the same creature, same scale, body aligned to common anchor, same action stages left to right. Column 1 idle neutral, 2 poised idle with small movement, 3–6 four cyclic differentiated movement poses, 7 attack crouched windup, 8 attack stretched forward contact, 9 attack recoiling recovery, 10 death thrown sideways, 11 death falling on side, 12 death collapsed intact on ground. Death sprites remain visibly large and distinct. Keep all extremities within the cell and generous pure magenta gutters between poses. Flat pure opaque #FF00FF magenta background across the entire canvas. No grid lines, no boxes, no effects, no glow, no text, no ground, no shadows, no props, no existing game or character references. Fill all 24 cells with intact sprites; no cropping at edges.
```

## [mine-beetle.png](raw/mine-beetle.png)

Generated 2026-12-03.

Selected the original for its split stone shell, low stance and distinct upside-down collapse. Both rows use the complete 2172×724 sheet with equal-width cuts. Built at 38 px.

ImageGen saved `$CODEX_HOME/generated_images/01a237ce-39d5-7502-942f-3bd943a812da/exec-8f562e1e-8fa2-4185-945a-0bf54f3f8034.png`.

```text
Use case: stylized-concept. Original pixel-art monster animation sprite sheet for a small fantasy action role-playing game, drawn from a slightly elevated three-quarter gameplay camera. A low broad mine beetle with three pairs of flat squat clawed legs, one short wedge-shaped shovel horn, two luminous ochre eyes and a bulky dark ochre umber rounded shell. Broad dorsal shell is shaped as a rough split stone shield with two pale shale streaks, forming a broad dome silhouette over tiny legs. Clean tightly clustered pixel-art contour outlines, six to nine colors, large readable shapes designed to reduce to a 32–64 pixel sprite. Cycle four clearly differentiated six-leg scuttling poses. At attack contact the shovel horn points out and the legs brace low. Back view emphasizes the split stony dome and hides eyes and face. Compose a wide landscape EXACT 12 columns by 2 rows, one isolated complete pose per equal-width cell, precisely 24 poses total, every cell filled. Two full-width rows, perfectly aligned column centers and evenly spaced. Top row SOUTH toward viewer, clearly shows face and front. Bottom row NORTH away from viewer, clearly shows back with no face. Both rows show the same creature, same scale, body aligned to common anchor, same action stages left to right. Column 1 idle neutral, 2 poised idle with small movement, 3–6 four cyclic differentiated movement poses, 7 attack crouched windup, 8 attack stretched forward contact, 9 attack recoiling recovery, 10 death thrown sideways, 11 death falling on side, 12 death collapsed intact on ground. Death sprites remain visibly large and distinct. Keep all extremities within the cell and generous pure magenta gutters between poses. Flat pure opaque #FF00FF magenta background across the entire canvas. No grid lines, no boxes, no effects, no glow, no text, no ground, no shadows, no props, no existing game or character references. Fill all 24 cells with intact sprites; no cropping at edges.
```

## [cave-bat.png](raw/cave-bat.png)

Generated 2026-12-03.

Selected the original for its scalloped wings and distinct high, wide and low flaps. Both rows use the complete 2172×724 sheet with cuts at x=188, 519, 741, 1434 and 1973 to preserve the wing tips. Built at 44 px.

ImageGen saved `$CODEX_HOME/generated_images/01a237ce-39d5-7502-942f-3bd943a812da/exec-11e45649-27c1-47e3-ac8d-f4418495084a.png`.

```text
Use case: stylized-concept. Original pixel-art monster animation sprite sheet for a small fantasy action role-playing game, drawn from a slightly elevated three-quarter gameplay camera. A cave bat with huge triangular scalloped violet-brown wrist wings, upright pointed ears and a tiny soft rose gray body. The wing shape reads like a wide sloping W with deep scallops, a much broader span than the body. Front has a little pale diamond snout and two dark eyes. Back has a ridge between shoulder blades, textured back, no eyes or snout. Clean tightly clustered pixel-art contour outlines, six to nine colors, large readable shapes designed to reduce to a 32–64 pixel sprite. Cycle four clearly different flapping silhouettes: high folded wings, broad horizontal wings, low swoop, and partly folded raised wings. At attack contact expose a tiny wedge muzzle and dive with high wings. Keep wing tips intact inside each cell. Compose a wide landscape EXACT 12 columns by 2 rows, one isolated complete pose per equal-width cell, precisely 24 poses total, every cell filled. Two full-width rows, perfectly aligned column centers and evenly spaced. Top row SOUTH toward viewer, clearly shows face and front. Bottom row NORTH away from viewer, clearly shows back with no face. Both rows show the same creature, same scale, body aligned to common anchor, same action stages left to right. Column 1 idle neutral, 2 poised idle with small movement, 3–6 four cyclic differentiated movement poses, 7 attack crouched windup, 8 attack stretched forward contact, 9 attack recoiling recovery, 10 death thrown sideways, 11 death falling on side, 12 death collapsed intact on ground. Death sprites remain visibly large and distinct. Keep all extremities within the cell and generous pure magenta gutters between poses. Flat pure opaque #FF00FF magenta background across the entire canvas. No grid lines, no boxes, no effects, no glow, no text, no ground, no shadows, no props, no existing game or character references. Fill all 24 cells with intact sprites; no cropping at edges.
```

## [hero-turnaround.png](raw/hero-turnaround.png)

Generated 2026-12-03.

Selected the re-export with five equal cells. It was the armed turnaround used before the unarmed body above replaced the packed strips. The original recording is in prototype commit `1e294b0`. It is not packed into the atlas.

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

## Terrain and obstacles for #113

Generated 2026-12-03 with the built-in ImageGen tool. The style input for the obstacle sheets and the first meadow attempt was `art-prototype/out/scene-meadow.png` from prototype commit `1e294b0`.

The three terrain manifests feed the square floor sources and the isolated magenta obstacle cels into `bun run art:build`. The pipeline resizes the floors to 32×32 with Lanczos and quantizes them to the frozen palette. It removes the obstacle backgrounds, trims the visible bounds, resizes to the collision dimensions with space for the 1px outline, and quantizes. The floor edges receive the same processing as the rest of the tile.

The selected meadow and temple drafts got a whole-image color grade before the build so their original tufts and stone joints survive quantization. For each input pixel, apply `clamp(round(outputPivot + gain × (input - inputPivot)), 0, 255)` separately to the RGB channels. The three input assets are listed below. Runtime tint on meadow and temple brings out the intended terrain hues while the checked PNGs use the frozen palette.

### [Windmill Meadow floor](raw/windmill-meadow-floor.png) · selected

The graphical grass tufts stayed visible after a uniform grade from input pivot `(168, 162, 116)` to output pivot `(177, 171, 125)` with gain `(0.8, 2.25, 1)`. The grade is the checked-in pipeline input. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-cdd19da4-04f7-45c7-a38c-e3c61a33e4ed.png`.

```text
Use case: stylized-concept. One seamless orthographic full-bleed square grass tile for a quiet original meadow. Large deliberately clustered pixel art drawn for 32×32 reduction. About six to ten little blade tufts with 2-4 blades each, visibly irregular in position and size and sticking up about 3-5 logical pixels, spread with breathing room over ground. Pixel art shapes with flat color. Base soil-turf color #B1AA7D, grass blades in lightly contrasting desaturated green #BDC484 and #86A369 accents. The lighter tufts occupy about 15%-25% of the square. Broad quiet fields of warm yellow-green as the base. Show some tufts cut by the edges and matched on the opposite edge. No bright green, textured grain, confetti, stipple, dots, central dirt patch, vignette, frame lines, lighting or objects above the grass. This is one production ground tile with no lettering, fully covered from corner to corner. The tile must look quiet beneath small pastel monsters and high-saturation attack indicators.
```

### [Abandoned Mine floor](raw/abandoned-mine-floor.png) · selected

Selected the first draft for its quiet brown bedrock and low-contrast shale chips. The square generation is the pipeline input. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-bba12633-8050-4bb9-880b-aa580af3536b.png`.

```text
Use case: stylized-concept. Original production raster asset for a fantasy action RPG. Top-down orthographic full-bleed floor tile. Whole image is one square tile, intended to be downsampled to a 32x32 pixel tile and repeated hundreds of times. Exactly continuous at both pairs of opposite edges. Keep a continuous, subdued base hue across the outer rows and columns and stable texture density all over; no border band, seam line, gradients, shadow, vignette, margins, glow, text, or distinct central motif. Draw low-frequency, low-contrast clustered pixel textures, with fewer than five tonal steps. Avoid fine noise as it will disappear on downsampling. Abandoned mine. Medium brown rock dust and worn earthen bedrock; tiny silt marks and a few diffuse flattish embedded darker stone chips suggest rock underfoot. Quiet dusty warm brown values around #a58569 with subtle low-contrast marks; no gold highlights, no wooden rails, no big rocks or isolated gravel piles.
```

### [Sunken Temple floor](raw/sunken-temple-floor.png) · selected

Selected the draft with broad irregular slabs and sparse wet highlights. Applied a uniform grade from input pivot `(115, 121, 90)` to output pivot `(112, 127, 91)` with gain `(3.3, 4.4, 2.5)`. The grade is the checked-in pipeline input. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-4eb45343-95ce-4be8-83a6-e3e6ca5a2697.png`.

```text
Use case: stylized-concept. Original seamless game floor tile at 1:1 square. IMPORTANT scale: imagine just 32x32 logical pixels, then upscale those very large flat clusters with crisp edges. Make a sample of worn blue-green wet temple stone paved with 5 to 9 offset irregular broad slabs in the entire square, about 8-13 logical pixels across each. Use wide plain interiors with a few tiny muted flat wet highlights spread sparsely. Joints are irregular and broken along offset running bond edges with low contrast, one logical pixel wide, as if centuries of wear nearly closed the joints; some cut out through the picture edge and should join up from the opposite edge. Use no per-pixel noise or checkerboard dithering. Use restrained hand-drawn outlined pixel motifs like weathered chibi RPG terrain, top-down orthographic with uniformly flat light. Retain almost equal overall darkness across the two seams so this texture does not show a repeating border. The three source tones approximate sage-gray #737c5d for middle slabs, #82a06d for occasional wet highlights, #677256 for softened seams, with close value and no purple or blue lines. The game will tint the asset green-blue after palette quantization. NO title, border frame, panels, perspective, centered big motif, rocks or objects above the surface. One fully covered square sample.
```

### Windmill Meadow obstacles

Selected all three cels for the original obstacles. The sources at these paths were replaced or composited for #130. Crop coordinates are zero-based left, top, width and height from the 1536×1024 sheet.

- [448×280 outcrop](raw/windmill-meadow-448x280.png) uses `(0, 0, 879, 496)`.
- [112×88 boulder cluster](raw/windmill-meadow-112x88.png) uses `(879, 0, 657, 496)`.
- [108×96 boulder](raw/windmill-meadow-108x96.png) uses `(0, 496, 879, 528)`.

ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-cdb843c7-061d-446e-927b-aceaf1c4a18b.png`.

```text
Use case: stylized-concept. Original production raster sprite sheet for a chibi fantasy action RPG played at 960x540. Match the reference's controlled outlined medium-resolution pixel clusters and elevated top-down three-quarter camera, with top and front planes visible, soft light from the upper left. Ignore all characters and foreground assets in the reference. Saturation restrained with strong simple silhouettes. Put each listed object alone in its own invisible cell on one completely flat opaque solid chroma-key magenta #FF00FF backdrop, separated by generous pure magenta. Each object must be complete, with squared broad base, nearly rectangular compact collision footprint filling the described proportions, object contact at base and no cast shadow or detail outside the footprint. No labels, grid lines, margins drawn inside the canvas, or existing game assets. Meadow obstacle sheet. 2x2 invisible cell layout, NO grid lines. Top left: broad 448:280 ratio massive moss-covered gray sandstone outcrop, three broad layered flat shelves on one joined squat rectangular rock base and tiny ochre wild grass clinging to top cracks. Top right: 112:88 ratio squat cluster of gray boulders fused into one broad compact rock slab, with pale meadow moss and short grass up top. Bottom left: 108:96 ratio one compact big weathered gray glacial boulder on its broad rock plinth, flatter upper left face and a little pale moss, visually distinct from the cluster. Bottom right completely magenta. Aim for the top plane in pale khaki and warm grays and dark desaturated olive sides. No scenery, flowers scattered on backdrop, or detached pixels.
```

### Abandoned Mine obstacles

Selected both cels from the 1536×1024 sheet. The two matching collision rectangles share the same pillar.

- [224×320 rock buttress](raw/abandoned-mine-224x320.png) uses `(0, 0, 917, 1024)`.
- [112×112 pillar](raw/abandoned-mine-112x112.png) uses `(917, 0, 619, 1024)`.

ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-d051d4da-5353-4be8-9243-89cf6fed2e04.png`.

```text
Use case: stylized-concept. Original production raster sprite sheet for a chibi fantasy action RPG played at 960x540. Match the reference's controlled outlined medium-resolution pixel clusters and elevated top-down three-quarter camera, with top and front planes visible, soft light from the upper left. Ignore all characters and foreground assets in the reference. Saturation restrained with strong simple silhouettes. Put each listed object alone in its own invisible cell on one completely flat opaque solid chroma-key magenta #FF00FF backdrop, separated by generous pure magenta. Each object must be complete, with squared broad base, nearly rectangular compact collision footprint filling the described proportions, object contact at base and no cast shadow or detail outside the footprint. No labels, grid lines, margins drawn inside the canvas, or existing game assets. Abandoned mine obstacle sheet, two objects side by side with ample pure magenta. Left: 224:320 tall footprint, big roofed wooden mine-support block, broad rock foundation spans entire width and depth beneath a timber construction braced against jagged rock core, read visually as a solid impassable rock buttress with squared timber braces, no open doorway or gaps. Right: 112:112 square footprint handsome single squared heavy timber mine pillar and its broad square stone foot, clearly distinct from the large buttress. Weathered brown wood with narrow ochre grain highlights and deep umber seams, a few gray worn rock facets.
```

### Sunken Temple obstacles

Selected all three cels from the 1536×1024 sheet. Collision rectangles of the same size share the corresponding prop.

- [96×96 column](raw/sunken-temple-96x96.png) uses `(0, 0, 768, 669)`.
- [64×64 column stump](raw/sunken-temple-64x64.png) uses `(768, 0, 768, 669)`.
- [588×40 partition](raw/sunken-temple-588x40.png) uses `(0, 669, 1536, 355)`.

ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-ae5587fc-fcee-4e28-9965-0b4c9bd356cf.png`.

```text
Use case: stylized-concept. Original production raster sprite sheet for a chibi fantasy action RPG played at 960x540. Match the reference's controlled outlined medium-resolution pixel clusters and elevated top-down three-quarter camera, with top and front planes visible, soft light from the upper left. Ignore all characters and foreground assets in the reference. Saturation restrained with strong simple silhouettes. Put each listed object alone in its own invisible cell on one completely flat opaque solid chroma-key magenta #FF00FF backdrop, separated by generous pure magenta. Each object must be complete, with squared broad base, nearly rectangular compact collision footprint filling the described proportions, object contact at base and no cast shadow or detail outside the footprint. No labels, grid lines, margins drawn inside the canvas, or existing game assets. Sunken temple obstacle sheet. Draw two objects side by side in the top half and one wide object across the bottom half. Top left: 96:96 square footprint, squat chipped square temple column with two broad stepped square footings, luminous sea patina on the top, visible shaft and cap. Top right: 64:64 footprint, distinct smaller broken squat square column stump with one broad base and chipped top with worn engraved pattern. Bottom: one straight very wide horizontal 588:40 footprint solid weathered wet-stone temple wall with several chunky ashlar courses visible, essentially a long rectangular carved stone partition fifteen times wider than tall, stretches almost full width, no gaps or openings, squared sharp ends. Blue-green gray wet silvery stone and spare olive patina on the objects; strong silhouette and visible depth despite the strip's shallow dimensions.
```

### Other floor drafts

#### Windmill Meadow · first draft

Used the prototype as a style reference. The generation inherited its wide aspect ratio, so it was replaced by square drafts. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-54157b3f-8ee7-47ae-bc3e-7a8af74332e1.png`.

```text
Use case: stylized-concept. Original production raster asset for a fantasy action RPG. Top-down orthographic full-bleed floor tile. Whole image is one square tile, intended to be downsampled to a 32x32 pixel tile and repeated hundreds of times. Exactly continuous at both pairs of opposite edges. Keep a continuous, subdued base hue across the outer rows and columns and stable texture density all over; no border band, seam line, gradients, shadow, vignette, margins, glow, text, or distinct central motif. Draw low-frequency, low-contrast clustered pixel textures, with fewer than five tonal steps. Avoid fine noise as it will disappear on downsampling. Meadow. Pale warm olive and muted yellow green short meadow turf, some subtle fine flattened straw grass clusters with very subdued tonal variation. The vivid green in the style reference is intentionally too saturated: aim for #b8be81 to #bec28b and soft low contrast. Use reference as visual vocabulary only, omit its characters and all objects.
```

#### Windmill Meadow · second draft

This square tiled within tolerance. Its texture nearly disappeared at 32×32, so it was replaced by the draft with visible grass tufts. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-57a90af4-268a-48cd-ba92-b5244195d402.png`.

```text
Use case: stylized-concept. SQUARE 1:1 image of an original production game tile for a fantasy action RPG, filling the entire square. One seamless orthographic floor tile for a quiet meadow. Warm light olive-yellow-green compact short turf, with soft flat sporadic pale straw clusters like restrained hand-drawn medium resolution game pixel art. Keep values in the close range #acb17c to #bec28b, low saturation and low contrast. Keep texture distributed evenly with opposite edges completely matching, no frame, margins, boundary color bands, lines, large isolated objects or dirt patches. Small clusters that survive downsampling to 32x32, leaving room for high-saturation battle overlays and pastel mobs. Render exactly square to maximize the size of the single usable tile. No perspective and no text.
```

#### Windmill Meadow · third draft

Most of the final tile collapsed to one palette color, so it was set aside. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-5d579d84-2b02-4918-838c-7473766e6316.png`.

```text
Use case: stylized-concept. Original one square game terrain tile. Draw a lively but subdued blanket of short meadow grass viewed directly from above, like medium-resolution hand-placed pixel art. Full-bleed continuous ground, tiled infinitely in both directions. Fine clusters of one to four pixels at 32x32 scale, scattered evenly over the entire square; no larger patches or isolated central motif. Colors are about 55% muted warm yellow-olive (#B1AA7D), 35% gentle pale olive (#BDC484), and 10% quiet tones between these. Deliberately arrange clearly legible light clustered marks all over the full square, including perimeter at uniform density. These two low-saturation tones should not blend into a single color when the tile is reduced to 32x32. Keep this square exactly 1:1, cover the edges completely and seamlessly, no border bands or line, no lighting gradient, shadow, perspective, characters or objects. The texture leaves room for bright combat indicators and pastel small sprites.
```

#### Abandoned Mine · alternate draft

The alternate foreground texture was redder and more saturated than the first draft. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-5a8472cd-b0f3-4834-ad78-a5e0ebef2580.png`.

```text
Use case: stylized-concept. Original square seamless game terrain tile of abandoned mine rocky loam. Draw in orthographic plan and full bleed at a native 32x32 pixel-art design enlarged for export. Medium brown #8C6454 packed earthen shale about 65% of the area, lighter warm gray-brown #9E866A flattish little exposed shale chips and abrasions for around 30%, plus intermediate tones only. Texture consists of small hand-drawn clustered stone marks a few finished pixels wide, distributed evenly in every part of the square including its edges so there is no gradient or blank band. Opposite edges join continuously in both axes, no frame, cut seams, large central stone, distinct objects, puddle, rails, labels or foreground. Surface stays quiet to keep saturated combat telegraphs readable.
```

#### Sunken Temple · first draft

This tiled within tolerance but its uniform stipple was replaced by the slab draft. ImageGen saved `$CODEX_HOME/generated_images/01a237bd-828d-7212-99ed-3b6c152b419d/exec-f94fe732-b7be-4b02-bd23-881dbd02f53f.png`.

```text
Use case: stylized-concept. Original production raster asset for a fantasy action RPG. Top-down orthographic full-bleed floor tile. Whole image is one square tile, intended to be downsampled to a 32x32 pixel tile and repeated hundreds of times. Exactly continuous at both pairs of opposite edges. Keep a continuous, subdued base hue across the outer rows and columns and stable texture density all over; no border band, seam line, gradients, shadow, vignette, margins, glow, text, or distinct central motif. Draw low-frequency, low-contrast clustered pixel textures, with fewer than five tonal steps. Avoid fine noise as it will disappear on downsampling. Sunken temple. Quiet blue-green wet worn stone, slightly smoother than the mine. Very shallow, low-contrast, small engraved worn irregular hairlines and damp patches in nearby tones. Close cool values around #658b85, #6e938b, #77978c. Stone should read flat, with no puddle or island outline and no large structured criss-cross or tiling grid.
```

## Windmill Meadow scenery samples for #128

Generated 2026-12-04 with Codex in-repo procedural stubs (no ImageGen) to exercise the extended terrain pipeline before #129/#130 production art. Selection: keep the smallest sources that still pass `art:check` transparency, foot alignment, and irregular overlay edges.

### `windmill-meadow-decoration-clump.png`

```text
Use case: stylized-concept. Original production cutout for a chibi fantasy action RPG meadow. One low meadow grass and wildflower clump, top-down three-quarter view, muted olive greens from the frozen palette, compact silhouette for a 28 by 22 px decoration cel. Flat opaque chroma-key magenta #FF00FF outside the clump only. No text, no existing game references.
```

### `windmill-meadow-108x96.png` (tall obstacle sample height)

```text
Reuse the production obstacle cel from #113. For #128 the manifest sets artwork height 120 px with a 96 px foot band so `art:check` can verify bottom alignment while #130 replaces the source with a taller final stump-and-rubble silhouette.
```

## Windmill Meadow ground and boundaries for #129

Generated 2026-12-04 by Codex as original native-resolution pixel drawings. Codex authored the pixel shapes, masks and seeded texture details directly in RGBA with Pillow. No ImageGen, external images, game references, or third-party assets were used. The committed raw PNGs are the build inputs. The existing pipeline trims cutouts, applies the frozen palette and 1 px ink outline, and exports the terrain textures. The prompts below record the original drawing briefs. Final likeness review is pending with the project owner under #131.

| Raw PNG in `raw/`                             | Prompt                                                                                                                                                                                                                                                                                                           | Selection                                                                                                                                                                               |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `windmill-meadow-overlay-road.png`            | Draw a continuous compacted pale ochre lane in top-down pixel art. Bring the lane in through the western forest opening, and fork before the central rock to skirt it north and south. Taper both branches into the grass in the eastern meadow. Use a shallow recessed ochre edge and sparse horizontal grains. | Selected a single connected mask over separate strips to avoid seam outlines at the Y. Kept native pixels at the western exit and transparent clearance between the forks.              |
| `windmill-meadow-overlay-entrance.png`        | Draw a low cobbled clearing inside a 240×188 px footprint. Use staggered chipped warm stone slabs and a ring of small pale boundary stones. Leave the ring open where the road enters from the west and exits east.                                                                                              | Selected staggered short stones and broken corners in place of uniform rectangular joints. Trimmed two pixels on each side to preserve an irregular transparent perimeter after export. |
| `windmill-meadow-overlay-grass-dark.png`      | Draw a wide, irregular shadowed olive turf patch with a darker lip and small tapered grass-tip marks. Keep it flush with the ground and leave everything outside it transparent.                                                                                                                                 | Selected the lobe with an uneven verge and quiet sage marks so it reads at map scale without resembling an obstacle.                                                                    |
| `windmill-meadow-overlay-grass-light.png`     | Draw a shallow patch of sunlit pale yellow-green grass with short tufts, a gently jagged perimeter, and a transparent background.                                                                                                                                                                                | Selected the lower-height silhouette to distinguish this clearing from the dark grass; retained the smaller tufts to avoid a second focal point.                                        |
| `windmill-meadow-overlay-dirt-verge.png`      | Draw a narrow, ragged strip of worn soil showing through grass with small flat clay and loam marks. Leave the surrounding area transparent.                                                                                                                                                                      | Selected the thin flat profile so repeated marks work beside the road shoulders.                                                                                                        |
| `windmill-meadow-border-north-woods.png`      | Draw dense broadleaf woods in a 160 px deep northern strip. Give overlapping trees a 3/4 top view with sage canopy clusters and dark foot shadows. Leave a small dark glade for a mill.                                                                                                                          | Selected staggered rows with a glade at the windmill position and cropped tree crowns at the camera limit.                                                                              |
| `windmill-meadow-border-east-woods.png`       | Draw a deep bank of broadleaf woods along the meadow’s east edge with varied tree heights, clustered leaf pixels, and a continuous dark forest bed.                                                                                                                                                              | Selected the offset four-column canopy after checking its foot shadow rhythm across the full eastern edge.                                                                              |
| `windmill-meadow-border-west-upper-woods.png` | Draw a dense bank of sage broadleaf trees and scattered ferns on the upper west edge. End the strip before the west lane approaches the clearing.                                                                                                                                                                | Selected a distinct upper stand with the end keyed to the road opening.                                                                                                                 |
| `windmill-meadow-border-west-lower-woods.png` | Draw the lower west stand with dark overlapping leaves and short earthy trunks. Start below the access lane and end at the creek margin.                                                                                                                                                                         | Selected a second tree arrangement so the stands on either side of the entrance do not mirror each other.                                                                               |
| `windmill-meadow-border-west-verge.png`       | Draw quiet dry meadow turf beneath the west road gap, with low-contrast marks from the existing meadow's ochre and olive palette.                                                                                                                                                                                | Selected the lighter turf rectangle to keep the road silhouette visible through the opening. The ground overlay draws above this grass.                                                 |
| `windmill-meadow-border-south-creek.png`      | Draw a meandering narrow creek along the southern edge, with horizontal sage ripples, stepped shadows at the banks, muddy shallows, reeds and pale stones.                                                                                                                                                       | Selected asymmetric bends and broken glints so the bank reads as flowing water within the fixed warm palette.                                                                           |
| `windmill-meadow-decoration-windmill.png`     | Draw a small original mill with an octagonal masonry base, a rust-red cap, four linen sails and a low plinth, seen in 3/4 top view. Keep the sails clear above the crown line and the background transparent.                                                                                                    | Selected the tilted four-sail silhouette and pale linen against the darker northern wood; anchored the base fully outside the playable meadow.                                          |
| `windmill-meadow-decoration-road-sign.png`    | Draw a low timber roadside sign with a carved light arrow and a single short stake, on transparent background.                                                                                                                                                                                                   | Selected the short 26 px profile and a painted symbol legible without a label.                                                                                                          |
| `windmill-meadow-decoration-road-stake.png`   | Draw one miniature worn timber waymark with a beveled cap and a pale diagonal slash, on transparent background.                                                                                                                                                                                                  | Selected an 18 px profile for spacing along the fork without suggesting a fence or changing walkability.                                                                                |
| `windmill-meadow-decoration-border-tuft.png`  | Draw a low uneven tuft of rushes and grass as a flat native-pixel cutout with a green shade, short fronds, and a transparent background.                                                                                                                                                                         | Selected a low horizontal profile that breaks the boundary line while leaving branches and other tall objects outside the walkable area.                                                |

## Windmill Meadow obstacles and low decorations for #130

Generated 2026-12-04 by Codex. The committed raw PNGs are the production sources. Codex drew the new silhouettes, planes, tree roots, bark grain, and low details at native resolution in RGBA with Pillow and the frozen palette. The mound reuses the original Codex/ImageGen stone outcrop from the _Windmill Meadow obstacles_ entry above as its base. No external images or existing game assets were used. The terrain pipeline adds the final 1 px outline, applies the palette, and anchors obstacle images by the bottom edge. The earlier decoration clump sample was replaced by the five separately authored low cutouts.

| Raw PNG in `raw/`                                      | Drawing brief                                                                                                                                                                                                                                 | Selection                                                                                                                                                                                                                                  |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `windmill-meadow-448x280.png`                          | Dress the layered stone outcrop in thick grass on its ledges. Add two rooted trees, a broadleaf on the lower-left terrace and a taller three-tier conifer on the upper-right terrace. Light from upper left and preserve the full stone base. | Selected two distinct crowns with visible trunks and roots. The roots touch the terraces at world points (730, 581) and (879, 514), inside the existing footprint x=576–1024, y=460–740. The 395 px canvas gives the crowns vertical room. |
| `windmill-meadow-112x88.png`                           | Draw a squat pile of large sandstone boulders, with a pale angular upper face, darker lower facets, and moss in the sheltered edges.                                                                                                          | Selected a taller rear boulder flanked by three low blocks. Small shaded seams keep the silhouette readable as a pile.                                                                                                                     |
| `windmill-meadow-108x96.png`                           | Draw an old, weathered stump with an uneven broken crown, visible annual rings and low roots among loose stones.                                                                                                                              | Selected the jagged open crown and roots fanning around the base, with four small fragments on the ground.                                                                                                                                 |
| `windmill-meadow-decoration-scatter-grass.png`         | Draw a compact tuft of short grass with asymmetric sage blades and no cast shadow.                                                                                                                                                            | Selected seven shallow blades and a narrow irregular strip of earth-tone shadow.                                                                                                                                                           |
| `windmill-meadow-decoration-scatter-flowers-gold.png`  | Draw three pale, straw-gold blossoms with darker centers on short branching stems.                                                                                                                                                            | Selected a staggered three-flower cluster to keep buds legible without forming a large bright patch.                                                                                                                                       |
| `windmill-meadow-decoration-scatter-flowers-coral.png` | Draw three warm coral blossoms with pale centers on short stems.                                                                                                                                                                              | Selected a slightly lower outer blossom and reused the stem silhouette for a matching second meadow color.                                                                                                                                 |
| `windmill-meadow-decoration-scatter-gravel.png`        | Draw two tiny ground-level sandstone chips, lit from upper left.                                                                                                                                                                              | Selected one broad chip and one low splinter with muted values so they read as walkable ground detail.                                                                                                                                     |
| `windmill-meadow-decoration-scatter-mushrooms.png`     | Draw two very low mushrooms with small rust caps and pale stalks nestled among grass.                                                                                                                                                         | Selected a staggered pair with narrow highlight pixels and a footprint below 20 px wide.                                                                                                                                                   |

## Windmill Meadow entrance and central landmark for #215

Generated on 2026-12-04 with built-in ImageGen, using the accepted original FakeRO v2 concept for lighting and material and a same-camera Phaser capture for placement. The player, scenery decorations, and HUD in the references do not appear in the textures.

| Production source                          | ImageGen direction                                                                                                                                                                | Normalization                                                                                                                                                                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `raw/windmill-meadow-448x280.png`          | Isolate the rooted broadleaf tree, pine, and layered mossy sandstone in a transparent sprite. Use natural broken ledges, staggered rear shoulders and a scalloped foreground toe. | Crop to alpha bounds and scale to the existing prop frame. Widen the west-facing terraces locally to bring the rock wall closer to the approach. Select colors from the existing foliage and stone ramps. The prop export adds the existing 1 px outline. |
| `raw/windmill-meadow-overlay-entrance.png` | Paint a flat Y-shaped trail with flush worn stone groups at the entrance, a compacted quiet tread, and irregular shoulders with muted clustered grass.                            | Register the plate to the matched camera, resample into the existing overlay, and return the branches to the underlying road mask at the overlay perimeter. Derive the low contact shade from the actual irregular rock toe.                              |

The committed raw PNGs are the normalized production sources. `bun run art:build` exports the terrain images. The entrance overlay uses `outline: false` to blend with the surrounding ground. Export still checks palette membership, binary alpha, and the irregular transparent perimeter. The entrance plate was regraded from the same ImageGen original with separate olive and ochre ramps. Registration and the irregular perimeter carry the branches back onto the underlying road. Local texture contrast retains worn paver joints, compacted soil, and short grass clusters. The outer band samples the older road and turf, while the low cast shade follows the existing rock toe. The entrance uses the nine ground additions in `assets/art/palette.json`. Existing assets, including the outlined rock prop, continue to use the original 32 entries.

ImageGen originals under `$CODEX_HOME/generated_images/01a24069-b167-7150-b27b-98630acf1645/` are `exec-47819a41-8710-46ba-8cee-0c42d325f1f9.png` (isolated hill) and `exec-95b0ac79-0286-4ab1-b6ca-24ee6920d437.png` (ground plate).

## Windmill Meadow full ground for #215

The continuation reuses the original FakeRO ImageGen grass and packed soil material atlas (`$CODEX_HOME/generated_images/01a2405d-a6b3-7293-a1ea-7170132593a3/exec-e12f013d-12b7-414c-91f9-e33f65c525b6.png`). The selected atlas has three horizontal bands: grass with small tufts, compacted tread, and worn paving. The ground was assembled from the first two bands, with the approved entrance pavers and tread sampled from the original representative plate recorded above. The two production sources contain the normalized art for the existing build.

- [Turf](raw/windmill-meadow-overlay-turf.png) overlaps grass samples across the meadow and grades them toward shade beneath the woods, lighter open glades, and cooler grass along the creek. Low contact shadows follow the feet of the three existing props. The cutout covers the walkable ground and feathers across the inner edges of the forest and creek strips. Its southern color grade samples the bank, with the outer grass fringe registered to the bank texels.
- [Road](raw/windmill-meadow-overlay-road.png) uses the existing fork mask, preserves the western approach and both branch routes, and replaces the hard outer line with a grass-to-soil shoulder. The center retains worn-paver and packed-earth detail from the accepted representative area. Both overlays use the existing ground palette and `outline: false`; the earlier entrance, grass-patch, and dirt-verge sources remain in `raw/` as references.
