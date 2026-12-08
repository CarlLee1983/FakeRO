import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test } from "vitest";
import { useArtPipelineFixture } from "./pipeline-fixture";

const { assetPath, build, run } = useArtPipelineFixture();
const key = "south/4/0";

test("art:check rejects a missing south-facing armed melee frame", async () => {
  await build();
  const path = assetPath("atlases/armed-melee.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  delete atlas.frames[key];
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(`${path}: missing frame "${key}"`);
});

test.each([
  { x: -1, message: '"x"' },
  { x: 1.5, message: '"x"' },
  { x: 100_000, message: 'frame "south/4/0" is outside the atlas' },
])("art:check rejects a directional armed melee frame at x=$x", async ({ x, message }) => {
  await build();
  const path = assetPath("atlases/armed-melee.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  atlas.frames[key].frame.x = x;
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toContain(key);
  expect(result.stderr).toContain(message);
});

test("art:check rejects two directional armed melee frames using the same rectangle", async () => {
  await build();
  const path = assetPath("atlases/armed-melee.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  const aliasedKey = "north/4/0";
  atlas.frames[key].frame = atlas.frames[aliasedKey].frame;
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toContain(key);
  expect(result.stderr).toContain(aliasedKey);
  expect(result.stderr).toContain("same rectangle");
});

test.each(["head", "shield"])("art:check rejects a %s anchor outside its frame", async (marker) => {
  await build();
  const path = assetPath("atlases/armed-melee.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  const { frame, anchor } = atlas.frames[key];
  anchor[marker].x = frame.w;
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(
    `${path}: frame "${key}" has a ${marker} anchor outside the frame`,
  );
});

test("art:check rejects a shield anchor with no depth flag", async () => {
  await build();
  const path = assetPath("atlases/armed-melee.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  delete atlas.frames[key].anchor.shieldInFront;
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(`${path}: frame "${key}" is missing shieldInFront`);
});

test("art:check rejects a directional armed melee frame with no visible pixels", async () => {
  await build();
  const path = assetPath("atlases/armed-melee.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  const { x, y, w, h } = atlas.frames[key].frame;
  const imagePath = assetPath("atlases/armed-melee.png");
  const erased = await sharp(imagePath)
    .composite([
      {
        input: { create: { width: w, height: h, channels: 4, background: "black" } },
        left: x,
        top: y,
        blend: "dest-out",
      },
    ])
    .png()
    .toBuffer();
  await writeFile(imagePath, erased);

  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(`${path}: frame "${key}" is blank`);
});
