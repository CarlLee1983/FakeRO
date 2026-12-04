import { expect, test } from "vitest";
import type { Rectangle } from "../domain/hunting-ground";
import { sunkenTemple } from "../domain/temple";
import { huntCameraBorderPx } from "./hunt-camera";
import { buildScenery } from "./scenery-layout";
import { templeScenery } from "./temple-scenery";

function overlaps(a: Rectangle, b: Rectangle) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test("沉沒神殿的四面積水收邊與傾倒石柱都在鏡頭邊界帶", () => {
  const fragments = buildScenery(sunkenTemple, templeScenery);
  const bounds = { x: 0, y: 0, ...sunkenTemple.world };
  const borders = fragments.filter(({ materialKey }) => materialKey.includes("/border-"));
  expect(borders.map(({ x, y, width, height }) => [x, y, width, height])).toEqual([
    [-160, -160, 1920, 160],
    [-160, 1200, 1920, 160],
    [-160, 0, 160, 1200],
    [1600, 0, 160, 1200],
  ]);
  const fallen = fragments.filter(({ materialKey }) => materialKey.includes("/decoration-fallen-"));
  expect(fallen).toHaveLength(16);
  for (const fragment of [...borders, ...fallen]) {
    expect(overlaps(fragment, bounds)).toBe(false);
    expect(fragment.x).toBeGreaterThanOrEqual(-huntCameraBorderPx);
    expect(fragment.y).toBeGreaterThanOrEqual(-huntCameraBorderPx);
    expect(fragment.x + fragment.width).toBeLessThanOrEqual(bounds.width + huntCameraBorderPx);
    expect(fragment.y + fragment.height).toBeLessThanOrEqual(bounds.height + huntCameraBorderPx);
  }
  expect(
    fallen.every(({ layer, sortY, y, height }) => layer === "upright" && sortY === y + height),
  ).toBe(true);
});

test("沉沒神殿的矮裝飾固定散佈並避開入口、石板大道、守門者廳和障礙物", () => {
  const fragments = buildScenery(sunkenTemple, templeScenery);
  expect(fragments).toEqual(buildScenery(sunkenTemple, templeScenery));
  const details = fragments.filter(({ materialKey }) =>
    /\/decoration-(stone-chips|reeds)$/.test(materialKey),
  );
  expect(details.length).toBeGreaterThan(100);
  expect(new Set(details.map(({ materialKey }) => materialKey))).toEqual(
    new Set(["sunken-temple/decoration-stone-chips", "sunken-temple/decoration-reeds"]),
  );
  const excluded = [
    sunkenTemple.entrance,
    ...sunkenTemple.obstacles,
    { x: 465, y: 72, width: 670, height: 250 },
    { x: 672, y: 322, width: 256, height: 878 },
    { x: 512, y: 541, width: 576, height: 58 },
    { x: 515, y: 848, width: 570, height: 48 },
  ];
  for (const detail of details) {
    expect(detail.height).toBeLessThanOrEqual(14);
    expect(excluded.some((area) => overlaps(area, detail))).toBe(false);
  }
  const flat = fragments.filter(({ layer }) => layer === "flat");
  expect(fragments.slice(0, flat.length)).toEqual(flat);
  expect(flat.every(({ sortY }) => sortY === Number.NEGATIVE_INFINITY)).toBe(true);
});

test("沉沒神殿的立柱和隔牆沿原碰撞腳底排序", () => {
  const props = buildScenery(sunkenTemple, templeScenery).filter(({ materialKey }) =>
    materialKey.startsWith("sunken-temple/prop-"),
  );
  expect(props.map(({ x, y, width, height, sortY }) => [x, y, width, height, sortY])).toEqual([
    [608, 198, 64, 64, 262],
    [928, 198, 64, 64, 262],
    [112, 360, 588, 40, 400],
    [900, 360, 588, 40, 400],
    [512, 512, 96, 96, 608],
    [992, 512, 96, 96, 608],
    [512, 812, 96, 96, 908],
    [992, 812, 96, 96, 908],
  ]);
  expect(props.every(({ layer }) => layer === "upright")).toBe(true);
});
