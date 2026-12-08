import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect } from "vitest";

export const production = fileURLToPath(new URL("../../../assets/art/", import.meta.url));
const command = fileURLToPath(new URL("pipeline.ts", import.meta.url));

export function useArtPipelineFixture() {
  let directory: string;

  function assetPath(...parts: string[]) {
    return join(directory, "assets/art", ...parts);
  }

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "fakero-art-"));
    await mkdir(assetPath("actors"), { recursive: true });
    await mkdir(assetPath("raw"));
    await cp(join(production, "palette.json"), assetPath("palette.json"));
    await cp(join(production, "actors/grass-rat.json"), assetPath("actors/grass-rat.json"));
    await cp(join(production, "raw/rat-sheet.png"), assetPath("raw/rat-sheet.png"));
    await mkdir(assetPath("atlases"));
    await cp(join(production, "atlases/armed-melee.json"), assetPath("atlases/armed-melee.json"));
    await cp(join(production, "atlases/armed-melee.png"), assetPath("atlases/armed-melee.png"));
    await mkdir(assetPath("ui"));
    await cp(join(production, "ui/inventory-icons.json"), assetPath("ui/inventory-icons.json"));
    await cp(join(production, "ui/inventory-icons.png"), assetPath("ui/inventory-icons.png"));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  function run(mode: "build" | "check") {
    return spawnSync("bun", [command, mode], { cwd: directory, encoding: "utf8" });
  }

  async function build() {
    const { status, stderr } = run("build");
    expect(status, stderr).toBe(0);
  }

  return { assetPath, build, run };
}
