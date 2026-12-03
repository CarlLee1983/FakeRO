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

const sourceSchema = z.object({
  colors: z.record(z.string().regex(/^[A-Z]$/), z.string().regex(/^#[0-9A-F]{6}$/)),
  angles: z.array(z.array(z.string()).min(1)).min(1),
});

interface WeaponGrid {
  readonly width: number;
  readonly height: number;
  readonly angles: readonly (readonly string[])[];
  readonly colors: Readonly<Record<string, RGB>>;
}

function paletteKeys(palette: readonly RGB[]) {
  return new Set(palette.map((rgb) => rgb.join(",")));
}

function loadGrid(path: string, raw: unknown, palette: readonly RGB[]): WeaponGrid {
  const parsed = sourceSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${path}: ${parsed.error.message}`);
  const { colors: legend, angles } = parsed.data;
  if (angles.length !== 8) {
    throw new Error(`${path}: expected 8 weapon angles, found ${angles.length}`);
  }
  const height = angles[0]?.length ?? 0;
  const width = angles[0]?.[0]?.length ?? 0;
  if (width === 0 || height === 0) throw new Error(`${path}: weapon angles are empty`);

  const allowed = paletteKeys(palette);
  const colors: Record<string, RGB> = {};
  for (const [letter, hex] of Object.entries(legend)) colors[letter] = color(hex);

  for (const [index, rows] of angles.entries()) {
    if (rows.length !== height) {
      throw new Error(`${path}: angle ${index} has ${rows.length} rows, expected ${height}`);
    }
    let ink = false;
    for (const [y, row] of rows.entries()) {
      if (row.length !== width) {
        throw new Error(
          `${path}: angle ${index} row ${y} has width ${row.length}, expected ${width}`,
        );
      }
      for (let x = 0; x < row.length; x++) {
        const glyph = row[x];
        if (glyph === ".") continue;
        ink = true;
        const rgb = glyph ? colors[glyph] : undefined;
        if (!rgb || !allowed.has(rgb.join(","))) {
          throw new Error(`${path}: angle ${index} color outside the frozen palette at ${x},${y}`);
        }
      }
    }
    if (!ink) throw new Error(`${path}: angle ${index} is blank`);
  }

  return { width, height, angles, colors };
}

function paintAngle(grid: WeaponGrid, index: number): Image {
  const source = canvas(grid.width, grid.height);
  const rows = grid.angles[index] ?? [];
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

function pack(grid: WeaponGrid) {
  const cels = grid.angles.map((_, index) => paintAngle(grid, index));
  const cell = cels[0];
  if (!cell) throw new Error("weapon appearance has no angles");
  const image = canvas(cell.width * cels.length, cell.height);
  for (const [index, cel] of cels.entries()) blit(cel, image, index * cell.width, 0);
  const grip = {
    x: Math.floor((grid.width - 1) / 2) + 1,
    y: Math.floor((grid.height - 1) / 2) + 1,
  };
  const pivot = { x: grip.x / cell.width, y: grip.y / cell.height };
  const frames = Object.fromEntries(
    cels.map((_, index) => {
      const frame = { x: index * cell.width, y: 0, w: cell.width, h: cell.height };
      return [
        String(index),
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
  return { image, frames, grip, cell };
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
  meta: z.object({ image: z.string(), size: z.object({ w: z.number(), h: z.number() }) }),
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
    throw new Error(`${pngPath}: pixels do not match the weapon appearance`);
  }
  const atlas = atlasMetadata.parse(JSON.parse(await readFile(jsonPath, "utf8")));
  const frames = Object.entries(packed.frames);
  if (Object.keys(atlas.frames).length !== frames.length) {
    throw new Error(`${jsonPath}: expected 8 weapon angles`);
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
      throw new Error(`${jsonPath}: ${key} does not match the weapon appearance`);
    }
  }
  if (
    atlas.meta.image !== document.meta.image ||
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
