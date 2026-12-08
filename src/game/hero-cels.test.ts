import { expect, test } from "vitest";
import atlas from "../../assets/art/atlases/hero.json";
import heroFemaleAtlas from "../../assets/art/atlases/hero-female.json";
import ironGuardAtlas from "../../assets/art/atlases/iron-guard.json";
import ironGuardFemaleAtlas from "../../assets/art/atlases/iron-guard-female.json";
import { armedMeleeFrame, armedMeleeTexture, attackContactMs } from "./armed-melee";
import {
  heroArmedMeleeLayers,
  heroPaperDollLayers,
  heroWalkCel,
  installPaperDollAtlas,
  paperDollImage,
} from "./hero-cels";
import { facings, walkCel } from "./paper-doll";

test("預覽從與獵場相同的西向圖層取得圖集裁切與鏡像錨點", () => {
  installPaperDollAtlas(
    "hero",
    {
      meta: { size: { w: 56, h: 56 } },
      frames: {
        "east/idle/0": {
          frame: { x: 0, y: 0, w: 56, h: 56 },
          pivot: { x: 0.5, y: 55 / 56 },
          anchor: { head: { x: 24, y: 5 } },
        },
      },
    },
    "/hero.png",
  );
  installPaperDollAtlas(
    "leather-cap",
    {
      meta: { size: { w: 36, h: 25 } },
      frames: {
        side: {
          frame: { x: 12, y: 0, w: 12, h: 25 },
          pivot: { x: 0.25, y: 0.2 },
        },
      },
    },
    "/leather-cap.png",
  );

  const layers = heroPaperDollLayers({ head: "leather-cap" }, "west", "idle", 0);
  expect(layers.map(paperDollImage)).toEqual([
    { imageUrl: "/hero.png", atlasWidth: 56, frame: { x: 0, y: 0, w: 56, h: 56 }, x: -28, y: -55 },
    {
      imageUrl: "/leather-cap.png",
      atlasWidth: 36,
      frame: { x: 12, y: 0, w: 12, h: 25 },
      x: -5,
      y: -55,
    },
  ]);
});

const walkSamples = [0, 45, 90, 135, 180, 225, 270, 315, 360];
const walk8 = [0, 4, 1, 5, 2, 6, 3, 7, 0];
const walk4 = [0, 0, 1, 1, 2, 2, 3, 3, 0];

test.each([
  ["hero", atlas],
  ["hero-female", heroFemaleAtlas],
  ["iron-guard", ironGuardAtlas],
  ["iron-guard-female", ironGuardFemaleAtlas],
] as const)("%s 的八向步行每 30 ms 換一格並在 360 ms 後循環", (texture, data) => {
  installPaperDollAtlas(texture, data, `${texture}.png`);
  const walk12 = [0, 4, 5, 1, 6, 7, 2, 8, 9, 3, 10, 11, 0];
  for (const [facing, row, mirrored] of [
    ["east", "east", false],
    ["southeast", "south-east", false],
    ["south", "south", false],
    ["southwest", "south-east", true],
    ["west", "east", true],
    ["northwest", "north-east", true],
    ["north", "north", false],
    ["northeast", "north-east", false],
  ] as const) {
    for (const [step, expected] of walk12.entries()) {
      const elapsed = step * 30;
      if (step > 0) {
        expect(heroWalkCel(facing, elapsed - 1, texture)).toBe(walk12[step - 1]);
      }
      const frame = heroWalkCel(facing, elapsed, texture);
      expect(frame).toBe(expected);
      const layers = heroPaperDollLayers(
        { weapon: "one-hand-sword", head: "leather-cap", shield: "wooden-shield" },
        facing,
        "move",
        frame,
        texture,
      );
      expect(layers.map(({ part }) => part).sort()).toEqual(["body", "head", "shield", "weapon"]);
      expect(layers.every(({ flipX }) => flipX === mirrored)).toBe(true);
      expect(layers.find(({ part }) => part === "body")?.frame).toBe(`${row}/walk/${expected}`);
    }
  }
});

test("舊圖集與未載入的圖集沿用四格步行，與怪物時序相同", () => {
  const frames = Object.fromEntries(
    Object.entries(atlas.frames).filter(([key]) => !/\/walk\/(?:[4-9]|1[01])$/.test(key)),
  );
  installPaperDollAtlas("hero", { ...atlas, frames }, "hero.png");
  for (const facing of facings) {
    expect(walkSamples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(walk4);
    expect(walkSamples.map((elapsed) => heroWalkCel(facing, elapsed, "missing"))).toEqual(walk4);
  }
  expect(walkSamples.map((elapsed) => walkCel(elapsed))).toEqual(walk4);
});

test("十二格步行缺少補間格的朝向回到四個主要姿勢", () => {
  const frames = Object.fromEntries(
    Object.entries(atlas.frames).filter(
      ([key]) => key !== "east/walk/5" && key !== "north-east/walk/9",
    ),
  );
  installPaperDollAtlas("hero", { ...atlas, frames }, "hero.png");
  for (const facing of ["east", "west", "northeast", "northwest"] as const) {
    expect(
      walkSamples.map((elapsed) => heroWalkCel(facing, elapsed)),
      facing,
    ).toEqual(walk4);
  }
  expect(heroWalkCel("south", 359)).toBe(11);
});

test("只有舊版八格的朝向每 45 ms 換一格", () => {
  const frames = Object.fromEntries(
    walk8.slice(0, -1).map((index) => [`east/walk/${index}`, atlas.frames["east/walk/0"]]),
  );
  installPaperDollAtlas("hero", { ...atlas, frames }, "hero.png");
  for (const facing of ["east", "west"] as const) {
    expect(walkSamples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(walk8);
    expect(heroWalkCel(facing, 359)).toBe(7);
  }
});

test("持武全身格在既有命中時點切入對應職業、造型與武器的命中格", () => {
  expect(armedMeleeFrame("hero", "dagger", "east", attackContactMs - 1)).toBe("0/3");
  expect(armedMeleeFrame("hero-female", "one-hand-sword", "west", attackContactMs)).toBe("3/4");
  expect(armedMeleeFrame("iron-guard", "two-hand-sword", "southeast", attackContactMs)).toBe("6/5");
  expect(armedMeleeFrame("iron-guard-female", "mace", "southwest", 242)).toBe("15/7");
  expect(armedMeleeFrame("hero", "mace", "west", attackContactMs)).toBeUndefined();
  expect(armedMeleeFrame("hero", undefined, "west", attackContactMs)).toBeUndefined();
});

test.each([
  ["east", "6"],
  ["west", "6"],
  ["southeast", "6"],
  ["southwest", "6"],
  ["south", "south/6"],
  ["north", "north/6"],
  ["northeast", "northeast/6"],
  ["northwest", "northeast/6"],
] as const)("鐵衛往%s以雙手劍準備、命中與收勢", (facing, row) => {
  expect(armedMeleeFrame("iron-guard", "two-hand-sword", facing, 109)).toBe(`${row}/4`);
  expect(armedMeleeFrame("iron-guard", "two-hand-sword", facing, 110)).toBe(`${row}/5`);
  expect(armedMeleeFrame("iron-guard", "two-hand-sword", facing, 240)).toBe(`${row}/9`);
});

test.each([
  ["west", "0/4", "side", true, 2, -12],
  ["south", "south/0/4", "front", false, -2, 12],
  ["north", "north/0/4", "back", false, -2, 12],
  ["northeast", "northeast/0/4", "side", false, -2, 12],
  ["northwest", "northeast/0/4", "side", true, 2, -12],
] as const)("持武朝%s以腳底為支點合成頭飾與盾牌", (facing, frame, view, flipX, shieldX, headX) => {
  installPaperDollAtlas(
    armedMeleeTexture,
    {
      meta: { size: { w: 100, h: 56 } },
      frames: {
        [frame]: {
          frame: { x: 0, y: 0, w: 100, h: 56 },
          pivot: { x: 0.3, y: 48 / 56 },
          anchor: { head: { x: 42, y: 14 }, shield: { x: 28, y: 34 }, shieldInFront: false },
        },
      },
    },
    "/armed-melee.png",
  );

  const layers = heroArmedMeleeLayers(
    { weapon: "dagger", head: "leather-cap", shield: "wooden-shield" },
    facing,
    1,
    "hero",
    attackContactMs,
  );
  expect(layers?.map(({ part, frame, offset, flipX }) => ({ part, frame, offset, flipX }))).toEqual(
    [
      { part: "shield", frame: view, offset: { x: shieldX, y: -14 }, flipX },
      { part: "body", frame, offset: { x: 0, y: 0 }, flipX },
      { part: "head", frame: view, offset: { x: headX, y: -34 }, flipX },
    ],
  );
});
