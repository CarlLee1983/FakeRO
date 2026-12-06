import { expect, test } from "vitest";
import atlas from "../../assets/art/atlases/hero.json";
import {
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

const samples = [0, 45, 90, 135, 180, 225, 270, 315, 360];
const extended = [0, 4, 1, 5, 2, 6, 3, 7, 0];
const standard = [0, 0, 1, 1, 2, 2, 3, 3, 0];

test("南、東南、東、北及其鏡射朝向每 45 ms 換一格並在 360 ms 後循環", () => {
  installPaperDollAtlas("hero", atlas, "hero.png");
  const extendedDirections = {
    south: "south",
    southeast: "south-east",
    southwest: "south-east",
    east: "east",
    west: "east",
    north: "north",
  } as const;
  for (const facing of facings) {
    if (facing === "northeast" || facing === "northwest") {
      expect(samples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(standard);
      continue;
    }
    expect(samples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(extended);
    expect(heroWalkCel(facing, 359)).toBe(7);
    const layers = heroPaperDollLayers(
      { weapon: "one-hand-sword", head: "leather-cap", shield: "wooden-shield" },
      facing,
      "move",
      heroWalkCel(facing, 45),
    );
    const mirrored = facing === "southwest" || facing === "west";
    expect(layers.map(({ part }) => part).sort()).toEqual(["body", "head", "shield", "weapon"]);
    expect(layers.every(({ flipX }) => flipX === mirrored)).toBe(true);
    expect(layers.find(({ part }) => part === "body")?.frame).toBe(
      `${extendedDirections[facing]}/walk/4`,
    );
  }
  expect(samples.map((elapsed) => walkCel(elapsed))).toEqual(standard);
});

test("舊圖集各向皆沿用四格步行", () => {
  const frames = Object.fromEntries(
    Object.entries(atlas.frames).filter(([key]) => !/\/walk\/[4-7]$/.test(key)),
  );
  installPaperDollAtlas("hero", { ...atlas, frames }, "hero.png");
  for (const facing of facings) {
    expect(samples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(standard);
  }
});

test("補間格缺失時只讓對應朝向降回四格步行", () => {
  const frames = Object.fromEntries(
    Object.entries(atlas.frames).filter(([key]) => key !== "east/walk/5"),
  );
  installPaperDollAtlas("hero", { ...atlas, frames }, "hero.png");
  for (const facing of ["east", "west"] as const) {
    expect(samples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(standard);
  }
  for (const facing of ["south", "southeast", "southwest", "north"] as const) {
    expect(samples.map((elapsed) => heroWalkCel(facing, elapsed))).toEqual(extended);
  }
});
