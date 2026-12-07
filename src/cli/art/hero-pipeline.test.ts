import { createHash } from "node:crypto";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "vitest";
import { production, useArtPipelineFixture } from "./pipeline-fixture";

const { assetPath, build, run } = useArtPipelineFixture();
const walkOrder = [0, 4, 5, 1, 6, 7, 2, 8, 9, 3, 10, 11];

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
      return cp(join(production, "raw", sheet), assetPath("raw", sheet));
    }),
  );
  await writeFile(
    assetPath("actors/hero.json"),
    JSON.stringify({
      ...manifest,
      walkInbetweens: undefined,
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
    .toFile(assetPath("raw/seated-fixture.png"));

  await build();
  const path = assetPath("atlases/hero.json");
  const imagePath = assetPath("atlases/hero.png");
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
  await installProductionHero();
  await build();
  const jsonPath = assetPath("atlases/hero.json");
  const atlas = JSON.parse(await readFile(jsonPath, "utf8"));
  const sitting = atlas.frames["east/sit/0"];
  if (fault === "pivot") {
    sitting.pivot.y = 0.5;
    await writeFile(jsonPath, JSON.stringify(atlas));
  } else {
    const pngPath = assetPath("atlases/hero.png");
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

test("rebuilds an identical hero atlas with an anchor on every frame", async () => {
  await installProductionHero();
  await build();
  const path = assetPath("atlases/hero.json");
  const imagePath = assetPath("atlases/hero.png");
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

  expect(frames).toHaveLength(105);
  expect(frames.filter(([key]) => key.includes("/walk/")).map(([key]) => key)).toEqual(
    heroDirections.flatMap((direction) => walkOrder.map((index) => `${direction}/walk/${index}`)),
  );
  for (const [key, cel] of frames) {
    const [direction, action, index] = key.split("/");
    expect(direction).toMatch(/^(?:south|south-east|east|north-east|north)$/);
    expect(action).toMatch(/^(?:idle|walk|attack|death|sit)$/);
    expect(index).toMatch(/^\d{1,2}$/);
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
    ...Object.values<{ sheet: string }>(manifest.walkInbetweens).map(({ sheet }) => sheet),
  ];
  await Promise.all([
    cp(manifestPath, assetPath("actors/hero.json")),
    ...sheets.map((sheet) => cp(join(production, "raw", sheet), assetPath("raw", sheet))),
  ]);
}

test("preserves walk inbetween pixels and existing frame positions in each row", async () => {
  await installProductionHero();
  await build();
  const path = assetPath("atlases/hero.json");
  const atlas = JSON.parse(await readFile(path, "utf8"));
  expect(atlas.meta.size).toEqual({ w: 1176, h: 280 });
  const atlasSheet = assetPath("atlases/hero.png");
  const review = await readFile(assetPath("review/hero-anchors.html"), "utf8");
  const poses = [
    "idle/0",
    "idle/1",
    "walk/0",
    "walk/1",
    "walk/2",
    "walk/3",
    "attack/0",
    "attack/1",
    "attack/2",
    "death/0",
    "death/1",
    "death/2",
    "sit/0",
  ];
  for (const [row, direction] of heroDirections.entries()) {
    const y = row * 56;
    for (const [column, pose] of poses.entries()) {
      expect(atlas.frames[`${direction}/${pose}`].frame).toEqual({
        x: column * 56,
        y,
        w: 56,
        h: 56,
      });
    }
    const sourceSheet = assetPath(`raw/hero-${direction}-walk.png`);
    for (let index = 4; index < 12; index++) {
      const left = (index - 4) * 56;
      const x = 728 + left;
      expect(atlas.frames[`${direction}/walk/${index}`].frame).toEqual({ x, y, w: 56, h: 56 });
      const actual = await sharp(atlasSheet)
        .extract({ left: x, top: y, width: 56, height: 56 })
        .raw()
        .toBuffer();
      const expected = await sharp(sourceSheet)
        .extract({ left, top: 0, width: 56, height: 56 })
        .raw()
        .toBuffer();
      expect(actual.equals(expected)).toBe(true);
    }

    const walkFrame = new RegExp(`data-frame="${direction}/walk/(\\d+)"`, "g");
    expect([...review.matchAll(walkFrame)].map((entry) => Number(entry[1]))).toEqual(walkOrder);
  }
  const check = run("check");
  expect(check.status, check.stderr).toBe(0);
});

test("builds and checks a legacy four-cel walk inbetween strip", async () => {
  await installProductionHero();
  const path = assetPath("actors/hero.json");
  const manifest = JSON.parse(await readFile(path, "utf8"));
  const { sheet, anchors } = manifest.walkInbetweens.south;
  const sheetPath = assetPath("raw", sheet);
  const legacyStrip = await sharp(sheetPath)
    .extract({ left: 0, top: 0, width: 224, height: 56 })
    .png()
    .toBuffer();
  await writeFile(sheetPath, legacyStrip);
  manifest.walkInbetweens = {
    south: {
      sheet,
      anchors: Object.fromEntries(
        Object.entries(anchors).filter(([pose]) => /^walk\/[4-7]$/.test(pose)),
      ),
    },
  };
  await writeFile(path, JSON.stringify(manifest));

  await build();
  const atlas = JSON.parse(await readFile(assetPath("atlases/hero.json"), "utf8"));
  expect(atlas.meta.size).toEqual({ w: 952, h: 280 });
  expect(Object.keys(atlas.frames).filter((key) => key.startsWith("south/walk/"))).toEqual(
    [0, 4, 1, 5, 2, 6, 3, 7].map((index) => `south/walk/${index}`),
  );
  const check = run("check");
  expect(check.status, check.stderr).toBe(0);
});

test("rejects a hero frame that is missing its anchors", async () => {
  await installProductionHero();
  await build();
  const path = assetPath("atlases/hero.json");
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
  const path = assetPath("atlases/hero.json");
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

async function installOverriddenHero(nativeStandingCels = false) {
  await Promise.all([
    ...heroDirections.map((direction) =>
      writeOpaqueSheet(
        assetPath("raw", `${direction}-fixture.png`),
        12,
        nativeStandingCels ? 56 : 54,
      ),
    ),
    writeOpaqueSheet(assetPath("raw", "seated-fixture.png"), 5, 54),
  ]);
  await writeFile(
    assetPath("actors/hero.json"),
    JSON.stringify({
      kind: "hero",
      height: 56,
      nativeStandingCels,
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

test("packs native hero standing cels pixel for pixel and rejects a changed cel", async () => {
  await installOverriddenHero(true);
  const region = { left: 0, top: 0, width: 56, height: 56 };
  const source = assetPath("raw/south-fixture.png");
  const atlas = assetPath("atlases/hero.png");
  const { data, info } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  data.set([184, 161, 132, 255], (8 * info.width + 4) * 4);
  await writeFile(source, await sharp(data, { raw: info }).png().toBuffer());

  await build();
  const expected = await sharp(source).extract(region).raw().toBuffer();
  const actual = await sharp(atlas).extract(region).raw().toBuffer();
  expect(actual.equals(expected)).toBe(true);
  const check = run("check");
  expect(check.status, check.stderr).toBe(0);

  const changed = await sharp(atlas).raw().toBuffer({ resolveWithObject: true });
  changed.data.set([34, 11, 32, 255], (8 * changed.info.width + 4) * 4);
  await writeFile(atlas, await sharp(changed.data, { raw: changed.info }).png().toBuffer());
  const corrupted = run("check");
  expect(corrupted.status).toBe(1);
  expect(corrupted.stderr).toMatch(/south\/idle\/0.*pixels do not match the standing sheet/);
});

test("quantizes sitting cels with the original palette beside native standing cels", async () => {
  await installOverriddenHero(true);
  const sitting = assetPath("raw/seated-fixture.png");
  const { data, info } = await sharp(sitting).raw().toBuffer({ resolveWithObject: true });
  data.set([184, 161, 132, 255], (8 * info.width + 4) * 4);
  await writeFile(sitting, await sharp(data, { raw: info }).png().toBuffer());

  await build();
  const pixel = await sharp(assetPath("atlases/hero.png"))
    .extract({ left: 677, top: 9, width: 1, height: 1 })
    .raw()
    .toBuffer();
  expect(Array.from(pixel)).toEqual([177, 170, 125, 255]);
});

test.each([
  [[184, 161, 132, 128], "expected binary alpha pixels"],
  [[255, 0, 0, 255], "color outside the frozen palette"],
] as const)("rejects invalid native standing source pixels %j", async (pixel, message) => {
  await installOverriddenHero(true);
  const source = assetPath("raw/south-fixture.png");
  const { data, info } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  data.set(pixel, (8 * info.width + 4) * 4);
  await writeFile(source, await sharp(data, { raw: info }).png().toBuffer());

  const result = run("build");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(`south/idle/0: ${message}`);
});

test("writes descriptor anchor overrides into the atlas", async () => {
  await installOverriddenHero();

  await build();
  const atlas = JSON.parse(await readFile(assetPath("atlases/hero.json"), "utf8"));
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
  const html = await readFile(assetPath("review/hero-anchors.html"), "utf8");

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

test("rebuilds all four paper dolls with distinct pixels and the v3 pose and anchor coverage", async () => {
  const bodies = ["hero", "hero-female", "iron-guard", "iron-guard-female"];
  const rawFiles = await readdir(join(production, "raw"));
  await Promise.all(
    rawFiles
      .filter((name) => /^(hero|iron-guard)-/.test(name))
      .map((name) => cp(join(production, "raw", name), assetPath("raw", name))),
  );
  await Promise.all(
    bodies.map((body) =>
      cp(join(production, "actors", `${body}.json`), assetPath("actors", `${body}.json`)),
    ),
  );

  await build();

  const expectedKeys = ["south", "south-east", "east", "north-east", "north"]
    .flatMap((facing) =>
      [
        ["idle", 2],
        ["walk", 12],
        ["attack", 3],
        ["death", 3],
        ["sit", 1],
      ].flatMap(([action, count]) =>
        Array.from({ length: Number(count) }, (_, index) => `${facing}/${action}/${index}`),
      ),
    )
    .sort();
  const images = new Set<string>();
  const v3 = JSON.parse(await readFile(assetPath("atlases", "hero.json"), "utf8"));
  for (const body of bodies) {
    const relative = `atlases/${body}`;
    const atlas = await readFile(assetPath(`${relative}.json`), "utf8");
    const image = await readFile(assetPath(`${relative}.png`));
    const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
    const imageHash = hash(image);
    images.add(imageHash);
    expect(imageHash, body).toBe(hash(await readFile(join(production, `${relative}.png`))));
    expect(atlas, body).toBe(await readFile(join(production, `${relative}.json`), "utf8"));
    const { frames } = JSON.parse(atlas);
    expect(Object.keys(frames).sort(), body).toEqual(expectedKeys);
    expect(frames, body).toEqual(v3.frames);
  }
  expect(images.size).toBe(4);
  const result = run("check");
  expect(result.status, result.stderr).toBe(0);
});
