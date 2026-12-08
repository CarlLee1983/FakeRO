import { mkdir, readdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { actorSchema, buildActor, checkActor } from "./actors";
import { writeAppearanceReviews } from "./appearance-review";
import { processAppearances } from "./appearances";
import { checkArmedMelee } from "./armed-melee";
import { assetId, basePaletteSize, color, paletteSchema } from "./images";
import { checkInventoryIcons } from "./inventory-icons";
import { processTerrain } from "./terrain";

const root = resolve("assets/art");

async function json(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new Error(`${path}: ${error}`);
  }
}

async function main() {
  const mode = process.argv[2];
  if (mode !== "build" && mode !== "check") throw new Error("Usage: art pipeline build|check");
  if (mode === "check") await checkInventoryIcons(root);

  const palettePath = join(root, "palette.json");
  const colors = paletteSchema.safeParse(await json(palettePath));
  if (!colors.success) throw new Error(`${palettePath}: ${colors.error.message}`);
  const groundPalette = colors.data.map(color);
  const palette = groundPalette.slice(0, basePaletteSize);
  const actors = join(root, "actors");
  const files = (await readdir(actors)).filter((name) => name.endsWith(".json")).sort();
  if (files.length === 0) throw new Error(`${actors}: no actor manifests`);
  if (mode === "build") await mkdir(join(root, "atlases"), { recursive: true });
  for (const name of files) {
    const path = join(actors, name);
    try {
      const id = assetId.parse(basename(name, ".json"));
      const actor = actorSchema.parse(await json(path));
      await (mode === "build" ? buildActor : checkActor)(root, id, actor, {
        base: palette,
        full: groundPalette,
      });
    } catch (error) {
      throw new Error(`${path}: ${error}`);
    }
  }

  const terrain = join(root, "terrain");
  const terrainFiles = await readdir(terrain).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const terrainManifests = terrainFiles.filter((name) => name.endsWith(".json")).sort();
  for (const name of terrainManifests) {
    const path = join(terrain, name);
    try {
      const id = assetId.parse(basename(name, ".json"));
      await processTerrain(root, id, path, { base: palette, ground: groundPalette }, mode);
    } catch (error) {
      throw new Error(`${path}: ${error}`);
    }
  }
  const appearanceCount = await processAppearances(root, palette, mode);
  if (mode === "build") await writeAppearanceReviews(root);
  else await checkArmedMelee(root);
  console.log(
    `Art ${mode}: ${files.length} actor atlases, ${terrainManifests.length} terrain sets, ${appearanceCount} appearances`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
