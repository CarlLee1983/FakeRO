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

async function actorRow(root: string, source: Source, height: number, palette: RGB[]) {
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
  return Promise.all(
    frames.map(async (frame) => {
      const targetWidth = Math.max(1, Math.round((bounds.width * height) / bounds.height));
      const resized = await resize(crop(frame, bounds), targetWidth, height);
      quantize(resized, palette);
      return outline(resized);
    }),
  );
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

export async function buildActor(root: string, id: string, actor: Actor, palette: RGB[]) {
  const ordered = Object.entries(actor.directions);
  const rows = await Promise.all(
    ordered.map(([, source]) => actorRow(root, source, actor.height - 2, palette)),
  );
  const width = Math.max(...rows.flat().map((frame) => frame.width));
  const height = actor.height;
  const atlas = canvas(width * poses.length, height * rows.length);
  const frames: Record<string, ReturnType<typeof frameMetadata>> = {};
  ordered.forEach(([direction], row) => {
    rows[row]?.forEach((frame, column) => {
      const x = column * width;
      const y = row * height;
      blit(frame, atlas, x + Math.floor((width - frame.width) / 2), y);
      frames[`${direction}/${poses[column]}`] = frameMetadata(x, y, width, height);
    });
  });

  const file = join(root, "atlases", id);
  await writeFile(`${file}.png`, await png(atlas));
  await writeFile(
    `${file}.json`,
    `${JSON.stringify(
      {
        frames,
        meta: {
          image: `${id}.png`,
          format: "RGBA8888",
          size: { w: atlas.width, h: atlas.height },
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
  const frames = Object.entries(atlas.frames);
  const expected = Object.keys(actor.directions).flatMap((direction) =>
    poses.map((pose) => `${direction}/${pose}`),
  );
  if (
    frames.length !== expected.length ||
    !expected.every((key) => Object.hasOwn(atlas.frames, key))
  ) {
    throw new Error(
      `${atlasPath}: expected idle/walk/attack/death frame counts 2/4/3/3 for each direction`,
    );
  }
  if (
    atlas.meta.image !== `${id}.png` ||
    atlas.meta.size.w !== image.width ||
    atlas.meta.size.h !== image.height
  ) {
    throw new Error(`${atlasPath}: metadata does not match ${imagePath}`);
  }
  const frameWidth = image.width / poses.length;
  const rects: Rect[] = [];
  for (const [
    key,
    {
      frame: { x, y, w, h },
    },
  ] of frames) {
    if (h !== actor.height || w !== frameWidth || x + w > image.width || y + h > image.height) {
      throw new Error(
        `${atlasPath}: ${key} has invalid frame dimensions or lies outside the atlas`,
      );
    }
    if (
      rects.some(
        (rect) =>
          x < rect.left + rect.width &&
          x + w > rect.left &&
          y < rect.top + rect.height &&
          y + h > rect.top,
      )
    ) {
      throw new Error(`${atlasPath}: ${key} overlaps another frame`);
    }
    rects.push({ left: x, top: y, width: w, height: h });
  }
  checkPixels(image, palette, imagePath);
  unionBounds(
    rects.map((rect) => crop(image, rect)),
    imagePath,
  );
}
