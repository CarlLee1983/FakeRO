import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { afterEach, beforeEach, expect, test } from "vitest";

const production = fileURLToPath(new URL("../../../assets/art/", import.meta.url));
const command = fileURLToPath(new URL("pipeline.ts", import.meta.url));
let directory: string;
let assets: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "fakero-art-"));
  assets = join(directory, "assets/art");
  await mkdir(join(assets, "actors"), { recursive: true });
  await mkdir(join(assets, "raw"));
  await cp(join(production, "palette.json"), join(assets, "palette.json"));
  await cp(join(production, "actors/grass-rat.json"), join(assets, "actors/grass-rat.json"));
  await cp(join(production, "raw/rat-sheet.png"), join(assets, "raw/rat-sheet.png"));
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

test("builds identical Phaser atlases from the same grass rat sheet", async () => {
  await build();
  const image = join(assets, "atlases/grass-rat.png");
  const atlas = join(assets, "atlases/grass-rat.json");
  const originalImage = await readFile(image);
  const originalAtlas = await readFile(atlas, "utf8");

  expect(JSON.parse(originalAtlas).frames).toMatchObject({
    "south/idle/0": { frame: { h: 38 } },
    "north/attack/1": { frame: { h: 38 }, pivot: { x: 0.5, y: 37 / 38 } },
  });
  expect(Object.keys(JSON.parse(originalAtlas).frames)).toHaveLength(24);

  await build();
  expect(await readFile(image)).toEqual(originalImage);
  expect(await readFile(atlas, "utf8")).toBe(originalAtlas);
});

test.each([
  [
    "frame count",
    (frames: Record<string, { frame: { h: number } }>) => {
      delete frames["north/attack/1"];
    },
    /2\/4\/3\/3/,
  ],
  [
    "frame dimensions",
    (frames: Record<string, { frame: { h: number } }>) => {
      const frame = frames["north/attack/1"];
      if (frame) frame.frame.h = 20;
    },
    /invalid frame dimensions/,
  ],
] as const)("rejects the wrong %s in a rendered atlas", async (_fault, mutate, message) => {
  await build();
  const path = join(assets, "atlases/grass-rat.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  mutate(atlas.frames);
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toMatch(message);
});

test("rejects swapping two valid atlas frame positions", async () => {
  await build();
  const path = join(assets, "atlases/grass-rat.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  const attack = atlas.frames["north/attack/1"];
  const collapse = atlas.frames["south/death/2"];
  [attack.frame, collapse.frame] = [collapse.frame, attack.frame];
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toMatch(/(?:north\/attack\/1|south\/death\/2).*position/);
});

test("rejects widening the PNG and every frame to the same incorrect width", async () => {
  await build();
  const path = join(assets, "atlases/grass-rat.json");
  const image = join(assets, "atlases/grass-rat.png");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  Object.values<{ frame: { w: number; x: number } }>(atlas.frames).forEach(({ frame }) => {
    frame.x = (frame.x / 35) * 36;
    frame.w = 36;
  });
  atlas.meta.size.w = 432;
  await writeFile(path, JSON.stringify(atlas));
  const wider = await sharp(image)
    .extend({ right: 12, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  await writeFile(image, wider);

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(image);
  expect(result.stderr).toContain("420×76");
});

test("rejects an off-palette pixel in a rendered atlas", async () => {
  await build();
  const path = join(assets, "atlases/grass-rat.png");
  const { data, info } = await sharp(path)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  data.set([255, 0, 255, 255], 0);
  await writeFile(path, await sharp(data, { raw: info }).png().toBuffer());

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toContain("color outside the frozen palette");
});

test("rejects a floor variant whose edge would show a seam", async () => {
  await build();
  await mkdir(join(assets, "terrain/meadow"), { recursive: true });
  await writeFile(
    join(assets, "terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      props: {},
    }),
  );
  const tile = join(assets, "terrain/meadow/tile-0.png");
  const data = Buffer.alloc(32 * 32 * 3);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      data.set(x === 0 ? [245, 238, 199] : [91, 96, 71], (y * 32 + x) * 3);
    }
  }
  await writeFile(
    tile,
    await sharp(data, { raw: { width: 32, height: 32, channels: 3 } })
      .png()
      .toBuffer(),
  );

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(tile);
  expect(result.stderr).toContain("edge seam");
});

test("builds 32px floor variants and a separate prop at its requested dimensions", async () => {
  await mkdir(join(assets, "terrain"));
  await writeFile(
    join(assets, "terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      props: { column: { sheet: "column.png", width: 34, height: 46 } },
    }),
  );
  await sharp({
    create: { width: 64, height: 64, channels: 3, background: "#858f5c" },
  })
    .png()
    .toFile(join(assets, "raw/meadow.png"));
  const pixels = Buffer.alloc(16 * 32 * 3);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 16; x++) {
      pixels.set(
        x > 2 && x < 13 && y > 2 && y < 29 ? [90, 58, 32] : [255, 0, 255],
        (y * 16 + x) * 3,
      );
    }
  }
  await sharp(pixels, { raw: { width: 16, height: 32, channels: 3 } })
    .png()
    .toFile(join(assets, "raw/column.png"));
  await build();

  const floor = join(assets, "terrain/meadow/tile-0.png");
  const prop = join(assets, "terrain/meadow/prop-column.png");
  expect(await sharp(floor).metadata()).toMatchObject({ width: 32, height: 32 });
  expect(await sharp(prop).metadata()).toMatchObject({ width: 34, height: 46 });
  const result = run("check");
  expect(result.status, result.stderr).toBe(0);
});

test("reports a source grid cut that would slice a pose", async () => {
  const sheet = join(assets, "raw/rat-sheet.png");
  const { data, info } = await sharp(sheet)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let x = 178; x < 184; x++) {
    data.set([53, 13, 45, 255], (200 * info.width + x) * 4);
  }
  await writeFile(sheet, await sharp(data, { raw: info }).png().toBuffer());
  const result = run("build");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(sheet);
  expect(result.stderr).toContain("cuts through a pose");
});
