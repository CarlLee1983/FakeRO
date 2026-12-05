import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import {
  assetId,
  blit,
  canvas,
  checkPixels,
  color,
  type Image,
  outline,
  png,
  type RGB,
  readImage,
} from "./images";

const legendSchema = z.record(z.string().regex(/^[A-Z]$/), z.string().regex(/^#[0-9A-F]{6}$/));
const rowsSchema = z.array(z.string()).min(1);
const sourceSchema = z.union([
  z.strictObject({ colors: legendSchema, angles: z.array(rowsSchema).min(1) }),
  z.strictObject({
    kind: z.enum(["head", "shield"]),
    colors: legendSchema,
    anchor: z.object({ x: z.int().nonnegative(), y: z.int().nonnegative() }),
    views: z.record(z.string(), rowsSchema),
  }),
]);

const viewKeys = ["front", "side", "back"] as const;

interface AppearanceGrid {
  readonly kind: "weapon" | "head" | "shield";
  readonly width: number;
  readonly height: number;
  readonly frames: readonly { key: string; rows: readonly string[] }[];
  readonly colors: Readonly<Record<string, RGB>>;
  readonly anchor: { readonly x: number; readonly y: number };
}

function paletteKeys(palette: readonly RGB[]) {
  return new Set(palette.map((rgb) => rgb.join(",")));
}

function loadGrid(path: string, raw: unknown, palette: readonly RGB[]): AppearanceGrid {
  const parsed = sourceSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${path}: ${parsed.error.message}`);
  const source = parsed.data;
  const frames =
    "angles" in source
      ? source.angles.map((rows, index) => ({ key: String(index), rows }))
      : viewKeys.map((key) => {
          const rows = source.views[key];
          if (!rows) throw new Error(`${path}: missing ${source.kind} view ${key}`);
          return { key, rows };
        });
  if ("angles" in source && frames.length !== 8) {
    throw new Error(`${path}: expected 8 weapon angles, found ${frames.length}`);
  }
  if ("views" in source && Object.keys(source.views).length !== viewKeys.length) {
    throw new Error(`${path}: expected front, side and back ${source.kind} views`);
  }
  const height = frames[0]?.rows.length ?? 0;
  const width = frames[0]?.rows[0]?.length ?? 0;
  if (width === 0 || height === 0) throw new Error(`${path}: appearance frames are empty`);
  const anchor =
    "anchor" in source
      ? source.anchor
      : { x: Math.floor((width - 1) / 2), y: Math.floor((height - 1) / 2) };
  if (anchor.x >= width || anchor.y >= height) {
    throw new Error(`${path}: anchor is outside the appearance cell`);
  }

  const allowed = paletteKeys(palette);
  const colors: Record<string, RGB> = {};
  for (const [letter, hex] of Object.entries(source.colors)) colors[letter] = color(hex);

  for (const { key, rows } of frames) {
    const label = "angles" in source ? `angle ${key}` : `${source.kind} view ${key}`;
    if (rows.length !== height) {
      throw new Error(`${path}: ${label} has ${rows.length} rows, expected ${height}`);
    }
    let ink = false;
    for (const [y, row] of rows.entries()) {
      if (row.length !== width) {
        throw new Error(`${path}: ${label} row ${y} has width ${row.length}, expected ${width}`);
      }
      for (let x = 0; x < row.length; x++) {
        const glyph = row[x];
        if (glyph === ".") continue;
        ink = true;
        const rgb = glyph ? colors[glyph] : undefined;
        if (!rgb || !allowed.has(rgb.join(","))) {
          throw new Error(`${path}: ${label} color outside the frozen palette at ${x},${y}`);
        }
      }
    }
    if (!ink) throw new Error(`${path}: ${label} is blank`);
  }

  return { kind: "kind" in source ? source.kind : "weapon", width, height, frames, colors, anchor };
}

function paintFrame(grid: AppearanceGrid, rows: readonly string[]): Image {
  const source = canvas(grid.width, grid.height);
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      const glyph = row[x];
      if (!glyph || glyph === ".") continue;
      const rgb = grid.colors[glyph];
      if (!rgb) continue;
      source.data.set([rgb[0], rgb[1], rgb[2], 255], (y * grid.width + x) * 4);
    }
  }
  return outline(source);
}

function pack(grid: AppearanceGrid) {
  const cels = grid.frames.map(({ rows }) => paintFrame(grid, rows));
  const cell = cels[0];
  if (!cell) throw new Error("appearance has no frames");
  const image = canvas(cell.width * cels.length, cell.height);
  for (const [index, cel] of cels.entries()) blit(cel, image, index * cell.width, 0);
  const pivot = { x: (grid.anchor.x + 1) / cell.width, y: (grid.anchor.y + 1) / cell.height };
  const frames = Object.fromEntries(
    grid.frames.map(({ key }, index) => {
      const frame = { x: index * cell.width, y: 0, w: cell.width, h: cell.height };
      return [
        key,
        {
          frame,
          rotated: false,
          trimmed: false,
          spriteSourceSize: { x: 0, y: 0, w: cell.width, h: cell.height },
          sourceSize: { w: cell.width, h: cell.height },
          pivot,
        },
      ];
    }),
  );
  return { image, frames };
}

async function readSource(root: string, id: string, palette: readonly RGB[]) {
  const path = join(root, "appearance-src", `${id}.json`);
  const raw = JSON.parse(await readFile(path, "utf8")) as unknown;
  return { path, grid: loadGrid(path, raw, palette) };
}

const atlasMetadata = z.object({
  frames: z.record(
    z.string(),
    z.object({
      frame: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
      pivot: z.object({ x: z.number(), y: z.number() }),
    }),
  ),
  meta: z.object({
    image: z.string(),
    kind: z.enum(["head", "shield"]).optional(),
    size: z.object({ w: z.number(), h: z.number() }),
  }),
});

export async function processAppearance(
  root: string,
  id: string,
  palette: readonly RGB[],
  mode: "build" | "check",
) {
  const { grid } = await readSource(root, id, palette);
  const packed = pack(grid);
  const directory = join(root, "appearances");
  const pngPath = join(directory, `${id}.png`);
  const jsonPath = join(directory, `${id}.json`);
  const document = {
    frames: packed.frames,
    meta: {
      app: "fakero-art",
      image: `${id}.png`,
      ...(grid.kind === "weapon" ? {} : { kind: grid.kind }),
      format: "RGBA8888",
      size: { w: packed.image.width, h: packed.image.height },
      scale: "1",
    },
  };

  if (mode === "build") {
    await mkdir(directory, { recursive: true });
    await writeFile(pngPath, await png(packed.image));
    await writeFile(jsonPath, `${JSON.stringify(document, null, 2)}\n`);
    return;
  }

  const image = await readImage(pngPath);
  checkPixels(image, [...palette], pngPath);
  if (
    image.width !== packed.image.width ||
    image.height !== packed.image.height ||
    !image.data.equals(packed.image.data)
  ) {
    throw new Error(`${pngPath}: pixels do not match the appearance`);
  }
  const atlas = atlasMetadata.parse(JSON.parse(await readFile(jsonPath, "utf8")));
  const frames = Object.entries(packed.frames);
  if (Object.keys(atlas.frames).length !== frames.length) {
    throw new Error(`${jsonPath}: expected ${frames.length} appearance frames`);
  }
  for (const [key, expected] of frames) {
    const actual = atlas.frames[key];
    if (
      !actual ||
      actual.frame.x !== expected.frame.x ||
      actual.frame.y !== expected.frame.y ||
      actual.frame.w !== expected.frame.w ||
      actual.frame.h !== expected.frame.h ||
      actual.pivot.x !== expected.pivot.x ||
      actual.pivot.y !== expected.pivot.y
    ) {
      throw new Error(`${jsonPath}: ${key} does not match the appearance`);
    }
  }
  if (
    atlas.meta.image !== document.meta.image ||
    atlas.meta.kind !== document.meta.kind ||
    atlas.meta.size.w !== packed.image.width ||
    atlas.meta.size.h !== packed.image.height
  ) {
    throw new Error(`${jsonPath}: metadata does not match ${pngPath}`);
  }
}

export async function processAppearances(
  root: string,
  palette: readonly RGB[],
  mode: "build" | "check",
) {
  const directory = join(root, "appearance-src");
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const manifests = files.filter((name) => name.endsWith(".json")).sort();
  for (const name of manifests) {
    const path = join(directory, name);
    try {
      const id = assetId.parse(basename(name, ".json"));
      await processAppearance(root, id, palette, mode);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith(path) || message.includes(path)) throw error;
      throw new Error(`${path}: ${message}`);
    }
  }
  return manifests.length;
}
