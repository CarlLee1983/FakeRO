import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  blit,
  canvas,
  checkPixels,
  crop,
  outline,
  png,
  positiveInt,
  quantize,
  type Rect,
  type RGB,
  readImage,
  removeMagenta,
  resize,
  sheetName,
  unionBounds,
} from "./images";

const states = [
  ["idle", 2],
  ["walk", 4],
  ["attack", 3],
  ["death", 3],
] as const;
const poses = states.flatMap(([state, count]) =>
  Array.from({ length: count }, (_, index) => `${state}/${index}`),
);
const directions = {
  hero: ["south", "south-east", "east", "north-east", "north"],
  monster: ["south", "north"],
  boss: ["south", "north"],
};

const sourceSchema = z.object({
  sheet: sheetName,
  rows: positiveInt,
  row: z.int().nonnegative(),
  cuts: z.record(z.string().regex(/^(?:[1-9]|1[01])$/), positiveInt).optional(),
});

export const actorSchema = z
  .object({
    kind: z.enum(["hero", "monster", "boss"]),
    height: positiveInt,
    directions: z.record(z.string(), sourceSchema),
  })
  .superRefine(({ kind, height, directions: source }, context) => {
    if (
      kind === "hero" ? height !== 56 : kind === "boss" ? height !== 96 : height < 32 || height > 64
    ) {
      context.addIssue({
        code: "custom",
        message: `${kind} frame height must be ${kind === "hero" ? "56" : kind === "boss" ? "96" : "32–64"} px`,
      });
    }
    if (
      Object.keys(source).length !== directions[kind].length ||
      !directions[kind].every((direction) => Object.hasOwn(source, direction))
    ) {
      context.addIssue({
        code: "custom",
        message: `${kind} requires directions: ${directions[kind].join(", ")}`,
      });
    }
  });

type Actor = z.infer<typeof actorSchema>;
type Source = z.infer<typeof sourceSchema>;

async function prepareRow(root: string, source: Source, height: number) {
  const path = join(root, "raw", source.sheet);
  const sheet = await readImage(path);
  if (source.row >= source.rows || sheet.width % poses.length || sheet.height % source.rows) {
    throw new Error(
      `${path}: expected grid of ${poses.length} columns × ${source.rows} rows with row ${source.row} present`,
    );
  }

  removeMagenta(sheet);
  const width = sheet.width / poses.length;
  const cellHeight = sheet.height / source.rows;
  const top = source.row * cellHeight;
  const cuts = Array.from(
    { length: poses.length + 1 },
    (_, index) => source.cuts?.[index] ?? index * width,
  );
  const paddedWidth = Math.max(...cuts.slice(1).map((cut, i) => cut - (cuts[i] ?? 0)));
  const frames = poses.map((_, index) => {
    const left = cuts[index] ?? 0;
    const right = cuts[index + 1] ?? 0;
    if (left >= right || right > sheet.width) {
      throw new Error(`${path} row ${source.row}: invalid frame cuts at pose ${index + 1}`);
    }
    for (let y = top; y < top + cellHeight; y++) {
      if (
        sheet.data[(y * sheet.width + left) * 4 + 3] ||
        sheet.data[(y * sheet.width + right - 1) * 4 + 3]
      ) {
        throw new Error(
          `${path} row ${source.row}: grid cuts through a pose at frame ${index + 1}`,
        );
      }
    }
    const centered = canvas(paddedWidth, cellHeight);
    const cell = crop(sheet, { left, top, width: right - left, height: cellHeight });
    blit(cell, centered, Math.floor((centered.width - cell.width) / 2), 0);
    return centered;
  });
  const bounds = unionBounds(frames, `${path} row ${source.row}`);
  const targetWidth = Math.max(1, Math.round((bounds.width * height) / bounds.height));
  return { frames, bounds, targetWidth };
}

function frameMetadata(x: number, y: number, w: number, h: number) {
  return {
    frame: { x, y, w, h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w, h },
    sourceSize: { w, h },
    pivot: { x: 0.5, y: (h - 1) / h },
  };
}

async function prepareAtlas(root: string, actor: Actor) {
  const rows = await Promise.all(
    Object.entries(actor.directions).map(async ([direction, source]) => ({
      direction,
      ...(await prepareRow(root, source, actor.height - 2)),
    })),
  );
  const frameWidth = Math.max(...rows.map((row) => row.targetWidth)) + 2;
  const frames = rows.flatMap(({ direction, frames, bounds, targetWidth }, row) =>
    frames.map((image, column) => ({
      key: `${direction}/${poses[column]}`,
      source: { image, bounds, targetWidth },
      metadata: frameMetadata(column * frameWidth, row * actor.height, frameWidth, actor.height),
    })),
  );
  return { frames, width: frameWidth * poses.length, height: actor.height * rows.length };
}

export async function buildActor(root: string, id: string, actor: Actor, palette: RGB[]) {
  const { frames, width, height } = await prepareAtlas(root, actor);
  const atlas = canvas(width, height);
  await Promise.all(
    frames.map(async ({ source, metadata: { frame } }) => {
      const resized = await resize(
        crop(source.image, source.bounds),
        source.targetWidth,
        frame.h - 2,
      );
      quantize(resized, palette);
      const cel = outline(resized);
      blit(cel, atlas, frame.x + Math.floor((frame.w - cel.width) / 2), frame.y);
    }),
  );

  const file = join(root, "atlases", id);
  await writeFile(`${file}.png`, await png(atlas));
  await writeFile(
    `${file}.json`,
    `${JSON.stringify(
      {
        frames: Object.fromEntries(frames.map(({ key, metadata }) => [key, metadata])),
        meta: {
          image: `${id}.png`,
          format: "RGBA8888",
          size: { w: width, h: height },
          scale: "1",
        },
      },
      null,
      2,
    )}\n`,
  );
}

const metadata = z.object({
  frames: z.record(
    z.string(),
    z.object({
      frame: z.object({
        x: z.int().nonnegative(),
        y: z.int().nonnegative(),
        w: positiveInt,
        h: positiveInt,
      }),
    }),
  ),
  meta: z.object({ image: sheetName, size: z.object({ w: positiveInt, h: positiveInt }) }),
});

export async function checkActor(root: string, id: string, actor: Actor, palette: RGB[]) {
  const file = join(root, "atlases", id);
  const atlasPath = `${file}.json`;
  const atlas = metadata.parse(JSON.parse(await readFile(atlasPath, "utf8")));
  const imagePath = `${file}.png`;
  const image = await readImage(imagePath);
  const expected = await prepareAtlas(root, actor);
  if (Object.keys(atlas.frames).length !== expected.frames.length) {
    throw new Error(
      `${atlasPath}: expected idle/walk/attack/death frame counts 2/4/3/3 for each direction`,
    );
  }
  if (image.width !== expected.width || image.height !== expected.height) {
    throw new Error(
      `${imagePath}: expected atlas dimensions ${expected.width}×${expected.height} from source sheets, got ${image.width}×${image.height}`,
    );
  }
  if (
    atlas.meta.image !== `${id}.png` ||
    atlas.meta.size.w !== image.width ||
    atlas.meta.size.h !== image.height
  ) {
    throw new Error(`${atlasPath}: metadata does not match ${imagePath}`);
  }
  const rects: Rect[] = [];
  for (const {
    key,
    metadata: { frame },
  } of expected.frames) {
    const actual = atlas.frames[key]?.frame;
    if (!actual) {
      throw new Error(
        `${atlasPath}: missing ${key}; expected idle/walk/attack/death frame counts 2/4/3/3 for each direction`,
      );
    }
    if (actual.w !== frame.w || actual.h !== frame.h) {
      throw new Error(
        `${atlasPath}: ${key} has invalid frame dimensions, expected ${frame.w}×${frame.h}`,
      );
    }
    if (actual.x !== frame.x || actual.y !== frame.y) {
      throw new Error(
        `${atlasPath}: ${key} has invalid frame position (${actual.x}, ${actual.y}), expected (${frame.x}, ${frame.y})`,
      );
    }
    rects.push({ left: frame.x, top: frame.y, width: frame.w, height: frame.h });
  }
  checkPixels(image, palette, imagePath);
  unionBounds(
    rects.map((rect) => crop(image, rect)),
    imagePath,
  );
}
