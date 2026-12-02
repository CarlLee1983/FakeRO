import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  assetId,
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
const terrainSchema = z.object({
  tiles: z.array(sheetName).min(1),
  props: z.record(
    assetId,
    z.object({
      sheet: sheetName,
      width: positiveInt.min(3),
      height: positiveInt.min(3),
    }),
  ),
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

export async function processTerrain(
  root: string,
  id: string,
  manifest: string,
  palette: RGB[],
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

  for (const [id, { sheet, width, height }] of Object.entries(terrain.props)) {
    const path = join(output, `prop-${id}.png`);
    if (mode === "build") {
      const input = join(root, "raw", sheet);
      const source = await readImage(input);
      removeMagenta(source);
      const bounds = unionBounds([source], input);
      const prop = await resize(crop(source, bounds), width - 2, height - 2);
      quantize(prop, palette);
      await writeFile(path, await png(outline(prop)));
    }
    const prop = await readImage(path);
    if (prop.width !== width || prop.height !== height) {
      throw new Error(`${path}: expected ${width}×${height} prop`);
    }
    checkPixels(prop, palette, path);
    unionBounds([prop], path);
  }
}
