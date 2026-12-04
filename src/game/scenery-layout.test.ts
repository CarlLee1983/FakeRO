import { expect, test } from "vitest";
import { huntingGrounds } from "../domain/hunting-grounds";
import { meadow } from "../domain/meadow";
import { sceneryByField } from "./scenery-data";
import { buildScenery, type SceneryFragment } from "./scenery-layout";

const meadowData = sceneryByField[meadow.id];
if (!meadowData) throw new Error("meadow scenery data missing");

test("同一輸入兩次呼叫輸出完全相同", () => {
  const first = buildScenery(meadow, meadowData);
  const second = buildScenery(meadow, meadowData);
  expect(second).toEqual(first);
});

test("輸出的每個元素字面值相同（確保純函式）", () => {
  const fragments = buildScenery(meadow, meadowData);
  expect(fragments).toEqual([
    {
      materialKey: "windmill-meadow/overlay-meadow-patch",
      x: 120,
      y: 520,
      width: 80,
      height: 56,
      layer: "flat",
      sortY: Number.NEGATIVE_INFINITY,
    },
    {
      materialKey: "windmill-meadow/border-meadow-woods",
      x: 0,
      y: 0,
      width: 320,
      height: 96,
      layer: "flat",
      sortY: Number.NEGATIVE_INFINITY,
    },
    {
      materialKey: "windmill-meadow/decoration-meadow-clump",
      x: 280,
      y: 570,
      width: 28,
      height: 22,
      layer: "flat",
      sortY: Number.NEGATIVE_INFINITY,
    },
    {
      materialKey: "windmill-meadow/prop-108x96",
      x: 1088,
      y: 280,
      width: 108,
      height: 96,
      layer: "upright",
      sortY: 376,
    },
    {
      materialKey: "windmill-meadow/prop-448x280",
      x: 576,
      y: 460,
      width: 448,
      height: 280,
      layer: "upright",
      sortY: 740,
    },
    {
      materialKey: "windmill-meadow/prop-112x88",
      x: 1248,
      y: 786,
      width: 112,
      height: 88,
      layer: "upright",
      sortY: 874,
    },
  ] satisfies SceneryFragment[]);
});

test("障礙物片段的排序基準 y 等於碰撞矩形下緣", () => {
  const fragments = buildScenery(meadow, meadowData).filter((f) => f.layer === "upright");
  for (const fragment of fragments) {
    expect(fragment.sortY).toBe(fragment.y + fragment.height);
  }
});

test("風車草原含有四類佈景樣本的平面片段", () => {
  const fragments = buildScenery(meadow, meadowData);
  const flat = fragments.filter((f) => f.layer === "flat");
  expect(flat.map((f) => f.materialKey)).toEqual([
    "windmill-meadow/overlay-meadow-patch",
    "windmill-meadow/border-meadow-woods",
    "windmill-meadow/decoration-meadow-clump",
  ]);
});

test("平面裝飾物排在最前且 sortY 為 -Infinity", () => {
  const dataWithFlat = {
    ...meadowData,
    decorations: [
      { materialKey: "flat-tile", x: 100, y: 100, width: 32, height: 32, layer: "flat" as const },
    ],
  };
  const fragments = buildScenery(meadow, dataWithFlat);
  expect(fragments[0]?.layer).toBe("flat");
  expect(fragments[0]?.sortY).toBe(Number.NEGATIVE_INFINITY);
});

test("三張獵場都有完整的障礙物素材定義", () => {
  for (const ground of huntingGrounds) {
    const data = sceneryByField[ground.id];
    expect(data, `${ground.name} 無佈景資料`).toBeDefined();
    if (!data) continue;
    for (const { width, height } of ground.obstacles) {
      const key = `${width}x${height}`;
      expect(data.obstacleMaterials[key], `${ground.name} 缺少障礙物素材 ${key}`).toBeTruthy();
    }
  }
});

test("直立片段依排序基準 y 升冪排列", () => {
  const fragments = buildScenery(meadow, meadowData);
  const uprights = fragments.filter((f) => f.layer === "upright");
  for (let i = 1; i < uprights.length; i++) {
    const current = uprights[i];
    const previous = uprights[i - 1];
    if (current && previous) {
      expect(current.sortY).toBeGreaterThanOrEqual(previous.sortY);
    }
  }
});
