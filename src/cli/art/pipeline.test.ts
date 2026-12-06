import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "vitest";
import { useArtPipelineFixture } from "./pipeline-fixture";

const { assetPath, build, run } = useArtPipelineFixture();

test("builds identical Phaser atlases from the same grass rat sheet", async () => {
  await build();
  const image = assetPath("atlases/grass-rat.png");
  const atlas = assetPath("atlases/grass-rat.json");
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
  ["iron-helm", [9999, 0], '"iron-helm" is outside'],
  ["iron-helm", [73, 48], '"iron-helm" is not aligned'],
  ["iron-helm", null, 'missing "iron-helm"'],
  ["slot-accessory", null, 'missing "slot-accessory"'],
] as const)("art:check rejects damaged inventory icon %s at %j", async (key, position, message) => {
  await build();
  const path = assetPath("ui/inventory-icons.json");
  const frames = JSON.parse(await readFile(path, "utf8"));
  if (position) frames[key] = position;
  else delete frames[key];
  await writeFile(path, JSON.stringify(frames));

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toContain(message);
});

test("art:check rejects a 24px icon cell with no visible pixels", async () => {
  await build();
  const manifest = assetPath("ui/inventory-icons.json");
  const frames = JSON.parse(await readFile(manifest, "utf8"));
  const [left, top] = frames["iron-helm"];
  const atlas = assetPath("ui/inventory-icons.png");
  const erased = await sharp(await readFile(atlas))
    .composite([
      {
        input: { create: { width: 24, height: 24, channels: 4, background: "black" } },
        left,
        top,
        blend: "dest-out",
      },
    ])
    .png()
    .toBuffer();
  await writeFile(atlas, erased);

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(manifest);
  expect(result.stderr).toContain('"iron-helm" points to a blank');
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
  const path = assetPath("atlases/grass-rat.json");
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
  const path = assetPath("atlases/grass-rat.json");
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
  const path = assetPath("atlases/grass-rat.json");
  const image = assetPath("atlases/grass-rat.png");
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
  const path = assetPath("atlases/grass-rat.png");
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
  await mkdir(assetPath("terrain/meadow"), { recursive: true });
  await writeFile(
    assetPath("terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      props: {},
    }),
  );
  const tile = assetPath("terrain/meadow/tile-0.png");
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

test("builds scenery overlays, border strips, decorations, and tall props", async () => {
  await mkdir(assetPath("terrain"));
  await writeFile(
    assetPath("terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      props: {
        stump: {
          sheet: "stump.png",
          footWidth: 24,
          footHeight: 16,
          width: 24,
          height: 28,
        },
      },
      decorations: {
        clump: { sheet: "clump.png", width: 18, height: 14 },
      },
      groundOverlays: {
        patch: { sheet: "patch.png", width: 40, height: 30 },
      },
      borderStrips: {
        woods: { sheet: "woods.png", width: 48, height: 24 },
      },
    }),
  );
  await sharp({
    create: { width: 64, height: 64, channels: 3, background: "#858f5c" },
  })
    .png()
    .toFile(assetPath("raw/meadow.png"));

  const magenta = (width: number, height: number, draw: (x: number, y: number) => boolean) => {
    const pixels = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        pixels.set(draw(x, y) ? [114, 128, 91] : [255, 0, 255], (y * width + x) * 3);
      }
    }
    return sharp(pixels, { raw: { width, height, channels: 3 } })
      .png()
      .toBuffer();
  };
  await writeFile(
    assetPath("raw/stump.png"),
    await magenta(16, 24, (x, y) => x > 3 && x < 12 && y > 6),
  );
  await writeFile(
    assetPath("raw/clump.png"),
    await magenta(18, 14, (x, y) => x > 4 && x < 13 && y > 5 && y < 11),
  );
  await writeFile(
    assetPath("raw/patch.png"),
    await magenta(40, 30, (x, y) => {
      const dx = x - 20;
      const dy = y - 15;
      return dx * dx + dy * dy < 80 && y > 4 && y < 26;
    }),
  );
  const woods = Buffer.alloc(48 * 24 * 3);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 48; x++) {
      woods.set(y > 10 && x % 9 > 2 ? [114, 128, 91] : [91, 96, 71], (y * 48 + x) * 3);
    }
  }
  await writeFile(
    assetPath("raw/woods.png"),
    await sharp(woods, { raw: { width: 48, height: 24, channels: 3 } })
      .png()
      .toBuffer(),
  );
  await build();

  expect(await sharp(assetPath("terrain/meadow/prop-stump.png")).metadata()).toMatchObject({
    width: 24,
    height: 28,
  });
  expect(await sharp(assetPath("terrain/meadow/decoration-clump.png")).metadata()).toMatchObject({
    width: 18,
    height: 14,
  });
  expect(await sharp(assetPath("terrain/meadow/overlay-patch.png")).metadata()).toMatchObject({
    width: 40,
    height: 30,
  });
  expect(await sharp(assetPath("terrain/meadow/border-woods.png")).metadata()).toMatchObject({
    width: 48,
    height: 24,
  });
  expect(run("check").status).toBe(0);
});

test("rebuilds an unoutlined ground overlay with extended colors without recoloring legacy overlays", async () => {
  await mkdir(assetPath("terrain"));
  await writeFile(
    assetPath("terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      groundOverlays: {
        legacy: { sheet: "patch.png", width: 16, height: 16 },
        painted: {
          sheet: "patch.png",
          width: 16,
          height: 16,
          outline: false,
          useGroundColors: true,
        },
      },
    }),
  );
  await sharp({ create: { width: 32, height: 32, channels: 3, background: "#B1AA7D" } })
    .png()
    .toFile(assetPath("raw/meadow.png"));
  const patch = Buffer.alloc(14 * 14 * 4);
  for (let y = 0; y < 14; y++) {
    for (let x = 0; x < 14; x++) {
      if (((x - 6.5) / 7) ** 2 + ((y - 6.5) / 4.5) ** 2 < 1) {
        patch.set([125, 143, 97, 255], (y * 14 + x) * 4);
      }
    }
  }
  await sharp(patch, { raw: { width: 14, height: 14, channels: 4 } })
    .png()
    .toFile(assetPath("raw/patch.png"));
  await build();

  const painted = assetPath("terrain/meadow/overlay-painted.png");
  const legacy = assetPath("terrain/meadow/overlay-legacy.png");
  const first = await readFile(painted);
  const pixels = async (path: string) => sharp(path).raw().toBuffer({ resolveWithObject: true });
  const modern = await pixels(painted);
  const original = await pixels(legacy);
  expect(modern.info).toMatchObject({ width: 16, height: 16, channels: 4 });
  const center = (8 * 16 + 8) * 4;
  expect([...modern.data.subarray(center, center + 4)]).toEqual([125, 143, 97, 255]);
  expect([...original.data.subarray(center, center + 4)]).toEqual([114, 128, 91, 255]);
  const ink = Buffer.from([34, 11, 32, 255]);
  const outlineOffset = original.data.indexOf(ink);
  expect(outlineOffset).toBeGreaterThanOrEqual(0);
  expect(modern.data.includes(ink)).toBe(false);
  expect(modern.data[outlineOffset + 3]).toBe(0);
  expect(run("check").status).toBe(0);

  await build();
  expect((await readFile(painted)).equals(first)).toBe(true);

  await cp(painted, legacy);
  const invalid = run("check");
  expect(invalid.status).toBe(1);
  expect(invalid.stderr).toContain("overlay-legacy.png: color outside the frozen palette");
});

test("rejects a rectangular ground overlay even with transparent padding", async () => {
  await mkdir(assetPath("terrain"));
  await writeFile(
    assetPath("terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      groundOverlays: { rectangle: { sheet: "patch.png", width: 16, height: 16, outline: false } },
    }),
  );
  for (const name of ["meadow.png", "patch.png"]) {
    await sharp({ create: { width: 32, height: 32, channels: 4, background: "#B1AA7D" } })
      .png()
      .toFile(assetPath("raw", name));
  }
  const result = run("build");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("ground overlay must have irregular transparent edges");
  const checked = run("check");
  expect(checked.status).toBe(1);
  expect(checked.stderr).toContain(
    "overlay-rectangle.png: ground overlay must have irregular transparent edges",
  );
});

test("builds 32px floor variants and a separate prop at its requested dimensions", async () => {
  await mkdir(assetPath("terrain"));
  await writeFile(
    assetPath("terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      props: {
        column: {
          sheet: "column.png",
          footWidth: 34,
          footHeight: 46,
          width: 34,
          height: 46,
        },
      },
    }),
  );
  await sharp({
    create: { width: 64, height: 64, channels: 3, background: "#858f5c" },
  })
    .png()
    .toFile(assetPath("raw/meadow.png"));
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
    .toFile(assetPath("raw/column.png"));
  await build();

  const floor = assetPath("terrain/meadow/tile-0.png");
  const prop = assetPath("terrain/meadow/prop-column.png");
  expect(await sharp(floor).metadata()).toMatchObject({ width: 32, height: 32 });
  expect(await sharp(prop).metadata()).toMatchObject({ width: 34, height: 46 });
  const result = run("check");
  expect(result.status, result.stderr).toBe(0);
});

test("reports a source grid cut that would slice a pose", async () => {
  const sheet = assetPath("raw/rat-sheet.png");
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

const swordRow = "....H....";
const swordAngle = Array.from({ length: 9 }, () => swordRow);

function swordSource(
  angles: readonly (readonly string[])[],
  colors: Record<string, string> = { H: "#8C6454" },
) {
  return JSON.stringify({ colors, angles });
}

async function writeSword(source: string) {
  const directory = assetPath("appearance-src");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "one-hand-sword.json"), source);
}

test("art:check rejects a weapon appearance that is missing an angle", async () => {
  await build();
  const source = assetPath("appearance-src/one-hand-sword.json");
  await writeSword(swordSource(Array.from({ length: 7 }, () => swordAngle)));

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(source);
  expect(result.stderr).toMatch(/expected 8 weapon angles, found 7/);
});

test.each([
  { id: "leather-cap", kind: "head" },
  { id: "wooden-shield", kind: "shield" },
] as const)("art:check rejects $kind appearance without a back view", async ({ id, kind }) => {
  const directory = assetPath("appearance-src");
  await mkdir(directory, { recursive: true });
  const source = join(directory, `${id}.json`);
  const manifest = {
    kind,
    colors: { H: "#8C6454" },
    anchor: { x: 0, y: 0 },
    views: { front: ["H"], side: ["H"] },
  };
  await writeFile(
    source,
    JSON.stringify({ ...manifest, views: { ...manifest.views, back: ["H"] } }),
  );
  await build();
  const atlas = JSON.parse(await readFile(assetPath("appearances", `${id}.json`), "utf8"));
  expect(Object.keys(atlas.frames)).toEqual(["front", "side", "back"]);
  expect(atlas.frames.front.pivot).toEqual({ x: 1 / 3, y: 1 / 3 });

  await writeFile(source, JSON.stringify(manifest));
  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(source);
  expect(result.stderr).toContain(`missing ${kind} view back`);
});

test("art:check rejects a weapon pixel outside the frozen palette", async () => {
  await build();
  await writeSword(
    swordSource(
      Array.from({ length: 8 }, () => swordAngle),
      { H: "#123456" },
    ),
  );

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(assetPath("appearance-src/one-hand-sword.json"));
  expect(result.stderr).toMatch(/angle 0 color outside the frozen palette at 4,0/);
});

test("art:check rejects a built weapon atlas pixel outside the frozen palette", async () => {
  await writeSword(swordSource(Array.from({ length: 8 }, () => swordAngle)));
  await build();
  const checked = run("check");
  expect(checked.status, checked.stderr).toBe(0);

  const imagePath = assetPath("appearances/one-hand-sword.png");
  const { data, info } = await sharp(await readFile(imagePath))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  data.set([1, 2, 3, 255], 0);
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile(imagePath);

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(imagePath);
  expect(result.stderr).toMatch(/color outside the frozen palette at 0,0/);
});
