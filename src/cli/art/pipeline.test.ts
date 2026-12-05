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
  await mkdir(join(assets, "ui"));
  await cp(join(production, "ui/inventory-icons.json"), join(assets, "ui/inventory-icons.json"));
  await cp(join(production, "ui/inventory-icons.png"), join(assets, "ui/inventory-icons.png"));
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
  ["iron-helm", [9999, 0], '"iron-helm" is outside'],
  ["iron-helm", [73, 48], '"iron-helm" is not aligned'],
  ["iron-helm", null, 'missing "iron-helm"'],
  ["slot-accessory", null, 'missing "slot-accessory"'],
] as const)("art:check rejects damaged inventory icon %s at %j", async (key, position, message) => {
  await build();
  const path = join(assets, "ui/inventory-icons.json");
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
  const manifest = join(assets, "ui/inventory-icons.json");
  const frames = JSON.parse(await readFile(manifest, "utf8"));
  const [left, top] = frames["iron-helm"];
  const atlas = join(assets, "ui/inventory-icons.png");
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

test("adds native-scale sitting cels in the correct direction rows and keeps the foot anchor", async () => {
  const manifest = JSON.parse(await readFile(join(production, "actors/hero.json"), "utf8"));
  const stripCels = [
    ["south", [141, 75, 67]],
    ["south-east", [114, 128, 91]],
    ["east", [158, 134, 106]],
    ["north-east", [237, 205, 162]],
    ["north", [205, 172, 140]],
  ] as const;
  const rows = [...stripCels].reverse();
  await Promise.all(
    rows.map(([direction]) => {
      const { sheet } = manifest.directions[direction];
      return cp(join(production, "raw", sheet), join(assets, "raw", sheet));
    }),
  );
  await writeFile(
    join(assets, "actors/hero.json"),
    JSON.stringify({
      ...manifest,
      directions: Object.fromEntries(
        rows.map(([direction]) => [direction, manifest.directions[direction]]),
      ),
      sittingSheet: "seated-fixture.png",
    }),
  );

  const strip = Buffer.alloc(270 * 54 * 4);
  stripCels.forEach(([, [r, g, b]], column) => {
    for (let y = 50; y < 54; y++) {
      for (let x = 26; x < 28; x++) {
        strip.set([r + 1, g, b, 255], (y * 270 + column * 54 + x) * 4);
      }
    }
  });
  await sharp(strip, { raw: { width: 270, height: 54, channels: 4 } })
    .png()
    .toFile(join(assets, "raw/seated-fixture.png"));

  await build();
  const path = join(assets, "atlases/hero.json");
  const imagePath = join(assets, "atlases/hero.png");
  const atlasJson = await readFile(path, "utf8");
  const atlas = JSON.parse(atlasJson);
  expect(Object.keys(atlas.frames)).toHaveLength(65);
  expect(atlas.meta.size).toEqual({ w: 728, h: 280 });
  const image = await readFile(imagePath);
  const pixels = await sharp(image).raw().toBuffer();
  rows.forEach(([direction, color], row) => {
    expect(atlas.frames[`${direction}/sit/0`]).toMatchObject({
      frame: { x: 672, y: row * 56, w: 56, h: 56 },
      pivot: { x: 0.5, y: 55 / 56 },
    });
    const pixel = (y: number) => {
      const offset = ((row * 56 + y) * 728 + 699) * 4;
      return Array.from(pixels.subarray(offset, offset + 4));
    };
    expect(pixel(49)).toEqual([0, 0, 0, 0]);
    expect(pixel(54)).toEqual([...color, 255]);
    expect(pixel(55)).toEqual([34, 11, 32, 255]);
  });

  const result = run("check");
  expect(result.status, result.stderr).toBe(0);
  await build();
  expect(await readFile(path, "utf8")).toBe(atlasJson);
  expect((await readFile(imagePath)).equals(image)).toBe(true);
}, 15_000);

test.each(["pixels", "pivot"] as const)("rejects incorrect sitting frame %s", async (fault) => {
  const manifestPath = join(production, "actors/hero.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const sheets = Object.values<{ sheet: string }>(manifest.directions).map(({ sheet }) => sheet);
  await Promise.all([
    cp(manifestPath, join(assets, "actors/hero.json")),
    ...[...sheets, manifest.sittingSheet].map((sheet) =>
      cp(join(production, "raw", sheet), join(assets, "raw", sheet)),
    ),
  ]);
  await build();
  const jsonPath = join(assets, "atlases/hero.json");
  const atlas = JSON.parse(await readFile(jsonPath, "utf8"));
  const sitting = atlas.frames["east/sit/0"];
  if (fault === "pivot") {
    sitting.pivot.y = 0.5;
    await writeFile(jsonPath, JSON.stringify(atlas));
  } else {
    const pngPath = join(assets, "atlases/hero.png");
    const { data, info } = await sharp(pngPath).raw().toBuffer({ resolveWithObject: true });
    const standing = atlas.frames["east/idle/0"].frame;
    for (let row = 0; row < standing.h; row++) {
      const from = ((standing.y + row) * info.width + standing.x) * 4;
      const to = ((sitting.frame.y + row) * info.width + sitting.frame.x) * 4;
      data.copy(data, to, from, from + standing.w * 4);
    }
    await writeFile(pngPath, await sharp(data, { raw: info }).png().toBuffer());
  }
  const result = run("check");
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toMatch(new RegExp(`east/sit/0.*${fault}`));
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

test("builds scenery overlays, border strips, decorations, and tall props", async () => {
  await mkdir(join(assets, "terrain"));
  await writeFile(
    join(assets, "terrain/meadow.json"),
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
    .toFile(join(assets, "raw/meadow.png"));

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
    join(assets, "raw/stump.png"),
    await magenta(16, 24, (x, y) => x > 3 && x < 12 && y > 6),
  );
  await writeFile(
    join(assets, "raw/clump.png"),
    await magenta(18, 14, (x, y) => x > 4 && x < 13 && y > 5 && y < 11),
  );
  await writeFile(
    join(assets, "raw/patch.png"),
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
    join(assets, "raw/woods.png"),
    await sharp(woods, { raw: { width: 48, height: 24, channels: 3 } })
      .png()
      .toBuffer(),
  );
  await build();

  expect(await sharp(join(assets, "terrain/meadow/prop-stump.png")).metadata()).toMatchObject({
    width: 24,
    height: 28,
  });
  expect(await sharp(join(assets, "terrain/meadow/decoration-clump.png")).metadata()).toMatchObject(
    {
      width: 18,
      height: 14,
    },
  );
  expect(await sharp(join(assets, "terrain/meadow/overlay-patch.png")).metadata()).toMatchObject({
    width: 40,
    height: 30,
  });
  expect(await sharp(join(assets, "terrain/meadow/border-woods.png")).metadata()).toMatchObject({
    width: 48,
    height: 24,
  });
  expect(run("check").status).toBe(0);
});

test("rebuilds an unoutlined ground overlay with extended colors without recoloring legacy overlays", async () => {
  await mkdir(join(assets, "terrain"));
  await writeFile(
    join(assets, "terrain/meadow.json"),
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
    .toFile(join(assets, "raw/meadow.png"));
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
    .toFile(join(assets, "raw/patch.png"));
  await build();

  const painted = join(assets, "terrain/meadow/overlay-painted.png");
  const legacy = join(assets, "terrain/meadow/overlay-legacy.png");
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
  await mkdir(join(assets, "terrain"));
  await writeFile(
    join(assets, "terrain/meadow.json"),
    JSON.stringify({
      tiles: ["meadow.png"],
      groundOverlays: { rectangle: { sheet: "patch.png", width: 16, height: 16, outline: false } },
    }),
  );
  for (const name of ["meadow.png", "patch.png"]) {
    await sharp({ create: { width: 32, height: 32, channels: 4, background: "#B1AA7D" } })
      .png()
      .toFile(join(assets, "raw", name));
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
  await mkdir(join(assets, "terrain"));
  await writeFile(
    join(assets, "terrain/meadow.json"),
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

test("rebuilds an identical hero atlas with an anchor on every frame", async () => {
  await installProductionHero();
  await build();
  const path = join(assets, "atlases/hero.json");
  const imagePath = join(assets, "atlases/hero.png");
  const atlasJson = await readFile(path, "utf8");
  const image = await readFile(imagePath);
  const frames = Object.entries<{
    frame: { w: number; h: number };
    pivot: { x: number; y: number };
    anchor: {
      hand?: { x: number; y: number };
      head?: { x: number; y: number };
      weaponAngle?: number;
      weaponInFront?: boolean;
      shieldInFront?: boolean;
    };
  }>(JSON.parse(atlasJson).frames);

  expect(frames).toHaveLength(65);
  for (const [key, cel] of frames) {
    const [direction, action, index] = key.split("/");
    expect(direction).toMatch(/^(?:south|south-east|east|north-east|north)$/);
    expect(action).toMatch(/^(?:idle|walk|attack|death|sit)$/);
    expect(index).toMatch(/^\d$/);
    expect(cel.pivot).toEqual({ x: 0.5, y: 55 / 56 });
    expect(cel.frame).toMatchObject({ h: 56 });
    const { head } = cel.anchor;
    expect(head).toEqual({
      x: expect.any(Number),
      y: expect.any(Number),
    });
    expect(Number.isInteger(head?.x)).toBe(true);
    expect(Number.isInteger(head?.y)).toBe(true);
    expect(head?.x).toBeGreaterThanOrEqual(0);
    expect(head?.y).toBeGreaterThanOrEqual(0);
    expect(head?.x).toBeLessThan(cel.frame.w);
    expect(head?.y).toBeLessThan(cel.frame.h);
    if (action === "sit") {
      expect(cel.anchor).toEqual({ head });
      continue;
    }
    expect(cel.anchor.hand).toEqual({
      x: expect.any(Number),
      y: expect.any(Number),
    });
    expect(Number.isInteger(cel.anchor.hand?.x)).toBe(true);
    expect(Number.isInteger(cel.anchor.hand?.y)).toBe(true);
    expect(cel.anchor.hand?.x).toBeGreaterThanOrEqual(0);
    expect(cel.anchor.hand?.y).toBeGreaterThanOrEqual(0);
    expect(cel.anchor.hand?.x).toBeLessThan(cel.frame.w);
    expect(cel.anchor.hand?.y).toBeLessThan(cel.frame.h);
    expect(cel.anchor.weaponAngle).toBeGreaterThanOrEqual(0);
    expect(cel.anchor.weaponAngle).toBeLessThanOrEqual(7);
    expect(Number.isInteger(cel.anchor.weaponAngle)).toBe(true);
    expect(cel.anchor.weaponInFront).toEqual(expect.any(Boolean));
    expect(cel.anchor.shieldInFront).toEqual(expect.any(Boolean));
  }

  await build();
  expect(await readFile(path, "utf8")).toBe(atlasJson);
  expect((await readFile(imagePath)).equals(image)).toBe(true);
}, 20_000);

async function installProductionHero() {
  const manifestPath = join(production, "actors/hero.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const sheets = [
    ...Object.values<{ sheet: string }>(manifest.directions).map(({ sheet }) => sheet),
    manifest.sittingSheet as string,
  ];
  await Promise.all([
    cp(manifestPath, join(assets, "actors/hero.json")),
    ...sheets.map((sheet) => cp(join(production, "raw", sheet), join(assets, "raw", sheet))),
  ]);
}

test("rejects a hero frame that is missing its anchors", async () => {
  await installProductionHero();
  await build();
  const path = join(assets, "atlases/hero.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  delete atlas.frames["south/walk/2"].anchor;
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toMatch(/south\/walk\/2 is missing anchors/);
});

test("rejects a sitting frame that is missing its head anchor", async () => {
  await installProductionHero();
  await build();
  const path = join(assets, "atlases/hero.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  delete atlas.frames["east/sit/0"].anchor.head;
  await writeFile(path, JSON.stringify(atlas));

  const result = run("check");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(path);
  expect(result.stderr).toMatch(/east\/sit\/0 is missing the head anchor/);
});

const heroDirections = ["south", "south-east", "east", "north-east", "north"] as const;

async function writeOpaqueSheet(path: string, columns: number, cell: number) {
  const width = columns * cell;
  const data = Buffer.alloc(width * cell * 4);
  for (let column = 0; column < columns; column++) {
    for (let y = 8; y < cell - 8; y++) {
      data.set([0, 0, 0, 255], (y * width + column * cell + 4) * 4);
    }
  }
  await sharp(data, { raw: { width, height: cell, channels: 4 } })
    .png()
    .toFile(path);
}

async function installOverriddenHero() {
  await Promise.all([
    ...heroDirections.map((direction) =>
      writeOpaqueSheet(join(assets, "raw", `${direction}-fixture.png`), 12, 54),
    ),
    writeOpaqueSheet(join(assets, "raw", "seated-fixture.png"), 5, 54),
  ]);
  await writeFile(
    join(assets, "actors/hero.json"),
    JSON.stringify({
      kind: "hero",
      height: 56,
      sittingSheet: "seated-fixture.png",
      sittingAnchors: { east: { head: { x: 7, y: 8 } } },
      directions: Object.fromEntries(
        heroDirections.map((direction) => [
          direction,
          {
            sheet: `${direction}-fixture.png`,
            row: 0,
            rows: 1,
            ...(direction === "south"
              ? { anchors: { "idle/0": { weaponAngle: 5, weaponInFront: false } } }
              : {}),
          },
        ]),
      ),
    }),
  );
}

test("writes descriptor anchor overrides into the atlas", async () => {
  await installOverriddenHero();

  await build();
  const atlas = JSON.parse(await readFile(join(assets, "atlases/hero.json"), "utf8"));
  expect(atlas.frames["south/idle/0"].anchor).toMatchObject({
    weaponAngle: 5,
    weaponInFront: false,
    shieldInFront: true,
  });
  expect(atlas.frames["south/idle/1"].anchor.weaponAngle).toBe(2);
  expect(atlas.frames["north/idle/0"].anchor).toMatchObject({
    weaponAngle: 6,
    weaponInFront: false,
    shieldInFront: false,
  });
  expect(atlas.frames["east/attack/1"].anchor.weaponAngle).toBe(1);
  expect(atlas.frames["south/death/0"].anchor.weaponAngle).toBe(4);
  expect(atlas.frames["east/sit/0"].anchor).toEqual({ head: { x: 7, y: 8 } });

  const result = run("check");
  expect(result.status, result.stderr).toBe(0);
});

test("review page shows each facing, action, and anchor", async () => {
  await installOverriddenHero();
  await build();
  const html = await readFile(join(assets, "review/hero-anchors.html"), "utf8");

  for (const direction of heroDirections) {
    expect(html).toContain(`data-direction="${direction}"`);
  }
  for (const action of ["idle", "walk", "attack", "death", "sit"]) {
    expect(html).toContain(`data-action="${action}"`);
  }
  expect(html).toContain('data-frame="south/idle/0"');
  expect(html).toContain('data-hand="');
  expect(html).toContain('data-weapon-angle="5"');
  expect(html).toContain('data-weapon-in-front="false"');
  expect(html).toContain('data-frame="east/sit/0"');
  expect(html).toContain('data-head="7,8"');
  expect(html).not.toContain('data-frame="east/sit/0" data-hand=');
  expect(html).toContain('data-point="hand"');
  expect(html).toContain('data-point="head"');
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
  const directory = join(assets, "appearance-src");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "one-hand-sword.json"), source);
}

test("art:check rejects a weapon appearance that is missing an angle", async () => {
  await build();
  const source = join(assets, "appearance-src/one-hand-sword.json");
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
  const directory = join(assets, "appearance-src");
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
  const atlas = JSON.parse(await readFile(join(assets, "appearances", `${id}.json`), "utf8"));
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
  expect(result.stderr).toContain(join(assets, "appearance-src/one-hand-sword.json"));
  expect(result.stderr).toMatch(/angle 0 color outside the frozen palette at 4,0/);
});

test("art:check rejects a built weapon atlas pixel outside the frozen palette", async () => {
  await writeSword(swordSource(Array.from({ length: 8 }, () => swordAngle)));
  await build();
  const checked = run("check");
  expect(checked.status, checked.stderr).toBe(0);

  const imagePath = join(assets, "appearances/one-hand-sword.png");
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
