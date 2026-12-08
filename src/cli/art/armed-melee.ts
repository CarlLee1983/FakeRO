import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { armedMeleeFrames, armedMeleeTexture } from "../../game/armed-melee";
import { crop, positiveInt, readImage } from "./images";

const coordinate = z.int().nonnegative();
const point = z.object({ x: z.number(), y: z.number() });
const size = z.object({ w: positiveInt, h: positiveInt });
const metadata = z.object({
  frames: z.record(
    z.string(),
    z.object({
      frame: size.extend({ x: coordinate, y: coordinate }),
      pivot: point,
      anchor: z.object({
        head: point,
        shield: point.optional(),
        shieldInFront: z.boolean().optional(),
      }),
      rotated: z.literal(false).optional(),
      trimmed: z.literal(false).optional(),
    }),
  ),
  meta: z.object({ image: z.string(), size }),
});

export async function checkArmedMelee(root: string) {
  const base = join(root, "atlases", armedMeleeTexture);
  const path = `${base}.json`;
  const imagePath = `${base}.png`;
  const source = await readFile(path, "utf8");
  const parsed = metadata.safeParse(JSON.parse(source));
  if (!parsed.success) throw new Error(`${path}: ${parsed.error.message}`);
  const { frames, meta } = parsed.data;

  for (const key of armedMeleeFrames) {
    if (!Object.hasOwn(frames, key)) throw new Error(`${path}: missing frame "${key}"`);
  }
  if (Object.keys(frames).length !== armedMeleeFrames.length) {
    throw new Error(`${path}: expected ${armedMeleeFrames.length} armed melee frames`);
  }

  const image = await readImage(imagePath);
  if (
    meta.image !== `${armedMeleeTexture}.png` ||
    meta.size.w !== image.width ||
    meta.size.h !== image.height
  ) {
    throw new Error(`${path}: metadata does not match ${imagePath}`);
  }

  const rectangles = new Map<string, string>();
  for (const [key, { frame, anchor }] of Object.entries(frames)) {
    const { x, y, w, h } = frame;
    if (x + w > image.width || y + h > image.height) {
      throw new Error(`${path}: frame "${key}" is outside the atlas`);
    }
    const rectangle = `${x},${y},${w},${h}`;
    const existing = rectangles.get(rectangle);
    if (existing !== undefined) {
      throw new Error(`${path}: frames "${existing}" and "${key}" use the same rectangle`);
    }
    rectangles.set(rectangle, key);

    for (const [name, marker] of Object.entries({ head: anchor.head, shield: anchor.shield })) {
      if (marker && (marker.x < 0 || marker.y < 0 || marker.x >= w || marker.y >= h)) {
        throw new Error(`${path}: frame "${key}" has a ${name} anchor outside the frame`);
      }
    }
    if (anchor.shield && anchor.shieldInFront === undefined) {
      throw new Error(`${path}: frame "${key}" is missing shieldInFront`);
    }

    const cel = crop(image, { left: x, top: y, width: w, height: h });
    if (!cel.data.some((value, offset) => offset % 4 === 3 && value !== 0)) {
      throw new Error(`${path}: frame "${key}" is blank`);
    }
  }
}
