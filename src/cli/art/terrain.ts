import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  assetId,
  blit,
  canvas,
  checkPixels,
  colorDistance,
  crop,
  type Image,
  outline,
  png,
  positiveInt,
  quantize,
  type RGB,
  readImage,
  readPixel,
  removeMagenta,
  resize,
  sheetName,
  unionBounds,
} from "./images";

const tileSize = 32;
// Compare every adjoining texel, including seams between different variants.
const maxEdgeDifference = 48;

const cutoutSchema = z.object({
  sheet: sheetName,
  width: positiveInt.min(3),
  height: positiveInt.min(3),
});

const propSchema = cutoutSchema.extend({
  footWidth: positiveInt.min(3),
  footHeight: positiveInt.min(3),
});

const groundOverlaySchema = cutoutSchema.extend({
  // Painted ground can feather into adjacent tiles without an inked silhouette.
  outline: z.boolean().default(true),
  useGroundColors: z.boolean().default(false),
});

const terrainSchema = z.object({
  tiles: z.array(sheetName).min(1),
  props: z.record(assetId, propSchema).default({}),
  decorations: z.record(assetId, cutoutSchema).default({}),
  groundOverlays: z.record(assetId, groundOverlaySchema).default({}),
  borderStrips: z.record(assetId, cutoutSchema).default({}),
});

function checkSeam(left: Image, right: Image, leftPath: string, rightPath: string) {
  for (let i = 0; i < tileSize; i++) {
    const across = colorDistance(
      readPixel(left.data, (i * tileSize + tileSize - 1) * 4),
      readPixel(right.data, i * tileSize * 4),
    );
    const down = colorDistance(
      readPixel(left.data, ((tileSize - 1) * tileSize + i) * 4),
      readPixel(right.data, i * 4),
    );
    if (Math.max(across, down) >= maxEdgeDifference ** 2) {
      throw new Error(
        `${leftPath} and ${rightPath}: edge seam exceeds color difference threshold at offset ${i}`,
      );
    }
  }
}

function checkTransparentCutout(image: Image, label: string, irregularEdges: boolean) {
  let transparent = false;
  let opaque = false;
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data.readUInt8(i) === 0) transparent = true;
    else opaque = true;
  }
  if (!transparent || !opaque) {
    throw new Error(`${label}: expected a transparent background with visible pixels`);
  }
  if (!irregularEdges) return;
  const bounds = unionBounds([image], label);
  const right = bounds.left + bounds.width - 1;
  const bottom = bounds.top + bounds.height - 1;
  const visible = (x: number, y: number) => image.data[(y * image.width + x) * 4 + 3] !== 0;
  const horizontal = [bounds.top, bottom].every((y) =>
    Array.from({ length: bounds.width }, (_, i) => bounds.left + i).every((x) => visible(x, y)),
  );
  const vertical = [bounds.left, right].every((x) =>
    Array.from({ length: bounds.height }, (_, i) => bounds.top + i).every((y) => visible(x, y)),
  );
  if (horizontal && vertical) {
    throw new Error(`${label}: ground overlay must have irregular transparent edges`);
  }
}

export function checkFootAligned(image: Image, footHeight: number, label: string) {
  const bounds = unionBounds([image], label);
  if (bounds.top + bounds.height !== image.height) {
    throw new Error(`${label}: obstacle art must align its bottom edge to the foot`);
  }
  let footPixels = false;
  for (let y = image.height - footHeight; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3]) footPixels = true;
    }
  }
  if (!footPixels) {
    throw new Error(`${label}: obstacle art must keep opaque pixels in the foot band`);
  }
}

async function buildCutout(
  root: string,
  sheet: string,
  width: number,
  height: number,
  palette: RGB[],
  outputPath: string,
  placement: "fill" | "fit-bottom" = "fill",
  withOutline = true,
) {
  const input = join(root, "raw", sheet);
  const source = await readImage(input);
  removeMagenta(source);
  const bounds = unionBounds([source], input);
  const cropped = crop(source, bounds);
  const innerWidth = width - 2;
  const innerHeight = height - 2;
  const cutout =
    placement === "fill"
      ? await resize(cropped, innerWidth, innerHeight)
      : canvas(innerWidth, innerHeight);
  if (placement === "fit-bottom") {
    const scale = Math.min(innerWidth / cropped.width, innerHeight / cropped.height);
    const scaled = await resize(
      cropped,
      Math.max(1, Math.round(cropped.width * scale)),
      Math.max(1, Math.round(cropped.height * scale)),
    );
    blit(scaled, cutout, Math.floor((innerWidth - scaled.width) / 2), innerHeight - scaled.height);
  }
  quantize(cutout, palette);
  const padded = withOutline ? outline(cutout) : canvas(width, height);
  if (!withOutline) blit(cutout, padded, 1, 1);
  await writeFile(outputPath, await png(padded));
}

async function processCutoutKind(
  root: string,
  entries: Record<
    string,
    z.infer<typeof cutoutSchema> & { outline?: boolean; useGroundColors?: boolean }
  >,
  prefix: "decoration" | "overlay" | "border",
  output: string,
  palette: RGB[],
  mode: "build" | "check",
  options: {
    irregularEdges?: boolean;
    opaque?: boolean;
    placement?: "fill" | "fit-bottom";
    groundPalette?: RGB[];
  } = {},
) {
  for (const [
    entryId,
    { sheet, width, height, outline: withOutline, useGroundColors },
  ] of Object.entries(entries)) {
    const path = join(output, `${prefix}-${entryId}.png`);
    const colors = useGroundColors ? (options.groundPalette ?? palette) : palette;
    if (mode === "build") {
      await buildCutout(root, sheet, width, height, colors, path, options.placement, withOutline);
    }
    const image = await readImage(path);
    if (image.width !== width || image.height !== height) {
      throw new Error(`${path}: expected ${width}×${height} ${prefix}`);
    }
    if (options.opaque) {
      checkPixels(image, colors, path, true);
    } else {
      checkPixels(image, colors, path);
      checkTransparentCutout(image, path, options.irregularEdges ?? false);
    }
    unionBounds([image], path);
  }
}

export async function processTerrain(
  root: string,
  id: string,
  manifest: string,
  { base: palette, ground: groundPalette }: { base: RGB[]; ground: RGB[] },
  mode: "build" | "check",
) {
  const terrain = terrainSchema.parse(JSON.parse(await readFile(manifest, "utf8")));
  const output = join(root, "terrain", id);
  if (mode === "build") await mkdir(output, { recursive: true });

  const tiles = await Promise.all(
    terrain.tiles.map(async (sheet, index) => {
      const path = join(output, `tile-${index}.png`);
      if (mode === "build") {
        const input = join(root, "raw", sheet);
        const source = await readImage(input);
        if (source.width !== source.height)
          throw new Error(`${input}: floor source must be square`);
        const tile = await resize(source, tileSize, tileSize);
        quantize(tile, palette);
        await writeFile(path, await png(tile));
      }
      const tile = await readImage(path);
      if (tile.width !== tileSize || tile.height !== tileSize) {
        throw new Error(`${path}: expected ${tileSize}×${tileSize} floor tile`);
      }
      checkPixels(tile, palette, path, true);
      return { tile, path };
    }),
  );
  for (const a of tiles) {
    for (const b of tiles) checkSeam(a.tile, b.tile, a.path, b.path);
  }

  for (const [propId, { sheet, footWidth, footHeight, width, height }] of Object.entries(
    terrain.props,
  )) {
    if (width !== footWidth) {
      throw new Error(`${manifest}: prop ${propId} art width must equal footWidth`);
    }
    if (height < footHeight) {
      throw new Error(`${manifest}: prop ${propId} art height must be at least footHeight`);
    }
    const path = join(output, `prop-${propId}.png`);
    if (mode === "build") await buildCutout(root, sheet, width, height, palette, path);
    const prop = await readImage(path);
    if (prop.width !== footWidth || prop.height !== height) {
      throw new Error(`${path}: expected ${footWidth}×${height} prop`);
    }
    checkPixels(prop, palette, path);
    checkFootAligned(prop, footHeight, path);
  }

  await processCutoutKind(root, terrain.decorations, "decoration", output, palette, mode, {
    placement: "fit-bottom",
  });
  await processCutoutKind(root, terrain.groundOverlays, "overlay", output, palette, mode, {
    irregularEdges: true,
    groundPalette,
    placement: "fit-bottom",
  });
  await processCutoutKind(root, terrain.borderStrips, "border", output, palette, mode, {
    opaque: true,
  });
}
