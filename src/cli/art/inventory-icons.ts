import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { equipmentPositions, equipmentSlotKind } from "../../domain/inventory";
import {
  cardCatalog,
  consumableCatalog,
  equipmentCatalog,
  materialCatalog,
} from "../../domain/items";
import { assetId, crop, readImage } from "./images";

const cellSize = 24;
const coordinate = z.int().nonnegative();
const iconFrames = z.record(assetId, z.tuple([coordinate, coordinate]));

export async function checkInventoryIcons(root: string) {
  const manifestPath = join(root, "ui", "inventory-icons.json");
  const atlasPath = join(root, "ui", "inventory-icons.png");
  const [manifest, atlas] = await Promise.all([
    readFile(manifestPath, "utf8"),
    readImage(atlasPath),
  ]);
  const parsed = iconFrames.safeParse(JSON.parse(manifest));
  if (!parsed.success) throw new Error(`${manifestPath}: ${parsed.error.message}`);
  const frames = parsed.data;
  const requiredIds = new Set([
    ...equipmentCatalog.map(({ id }) => id),
    ...materialCatalog.map(({ id }) => id),
    ...consumableCatalog.map(({ id }) => id),
    ...cardCatalog.map(({ id }) => id),
    ...equipmentPositions.map((position) => `slot-${equipmentSlotKind(position)}`),
  ]);

  for (const id of requiredIds) {
    if (!Object.hasOwn(frames, id)) {
      throw new Error(`${manifestPath}: missing "${id}"`);
    }
  }
  if (atlas.width % cellSize || atlas.height % cellSize) {
    throw new Error(`${atlasPath}: width and height must be multiples of ${cellSize}`);
  }

  for (const [id, [x, y]] of Object.entries(frames)) {
    if (x + cellSize > atlas.width || y + cellSize > atlas.height) {
      throw new Error(`${manifestPath}: "${id}" is outside the atlas at ${x},${y}`);
    }
    if (x % cellSize || y % cellSize) {
      throw new Error(
        `${manifestPath}: "${id}" is not aligned to the ${cellSize}px grid at ${x},${y}`,
      );
    }
    const icon = crop(atlas, { left: x, top: y, width: cellSize, height: cellSize });
    if (!icon.data.some((value, offset) => offset % 4 === 3 && value !== 0)) {
      throw new Error(`${manifestPath}: "${id}" points to a blank cell at ${x},${y}`);
    }
  }
}
