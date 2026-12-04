import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { readImage } from "../cli/art/images";
import { huntingGrounds } from "../domain/hunting-grounds";
import { meadow } from "../domain/meadow";
import { sceneryByField } from "./scenery-data";
import { buildScenery } from "./scenery-layout";

const meadowData = sceneryByField[meadow.id];
if (!meadowData) throw new Error("meadow scenery data missing");

test("同一輸入兩次呼叫輸出完全相同", () => {
  const first = buildScenery(meadow, meadowData);
  const second = buildScenery(meadow, meadowData);
  expect(second).toEqual(first);
});

test("風車地標在北側密林內，腳底在可走範圍外", () => {
  const fragments = buildScenery(meadow, meadowData);
  expect(fragments).toEqual(
    expect.arrayContaining([
      {
        materialKey: "windmill-meadow/decoration-windmill",
        x: 846,
        y: -154,
        width: 124,
        height: 142,
        layer: "upright",
        sortY: -12,
      },
    ]),
  );
  expect(fragments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        materialKey: "windmill-meadow/border-north-woods",
        x: -160,
        y: -160,
        width: 1920,
        height: 160,
        layer: "flat",
        sortY: Number.NEGATIVE_INFINITY,
      }),
    ]),
  );
});

test("入口小路連通西側缺口，在中央岩丘前分岔通往東北與東南", async () => {
  const fragments = buildScenery(meadow, meadowData);
  const road = fragments.find(
    (fragment) => fragment.materialKey === "windmill-meadow/overlay-road",
  );
  expect(road).toMatchObject({ layer: "flat", sortY: Number.NEGATIVE_INFINITY });
  if (!road) throw new Error("風車草原缺少小路");
  const image = await readImage(
    fileURLToPath(new URL(`../../assets/art/terrain/${road.materialKey}.png`, import.meta.url)),
  );
  const alphaAt = (x: number, y: number) =>
    image.data[((y - road.y) * image.width + x - road.x) * 4 + 3];

  for (const [x, y] of [
    [-154, 600],
    [200, 600],
    [482, 600],
    [542, 440],
    [720, 360],
    [1250, 198],
    [1418, 178],
    [550, 770],
    [728, 860],
    [1160, 956],
    [1446, 1039],
  ] as const) {
    expect(alphaAt(x, y), `小路應連通 (${x}, ${y})`).toBe(255);
  }
  expect(alphaAt(560, 600)).toBe(0);
  expect(alphaAt(792, 600)).toBe(0);
});

test("入口鋪面貼合安全區，路牌落在入口鋪面上", () => {
  const fragments = buildScenery(meadow, meadowData);
  expect(fragments).toEqual(
    expect.arrayContaining([
      {
        materialKey: "windmill-meadow/overlay-entrance",
        x: 80,
        y: 506,
        width: 240,
        height: 188,
        layer: "flat",
        sortY: Number.NEGATIVE_INFINITY,
      },
      {
        materialKey: "windmill-meadow/decoration-road-sign",
        x: 276,
        y: 523,
        width: 30,
        height: 26,
        layer: "upright",
        sortY: 549,
      },
    ]),
  );
});

test("障礙物片段的排序基準 y 等於碰撞矩形下緣", () => {
  const fragments = buildScenery(meadow, meadowData);
  expect(fragments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ materialKey: "windmill-meadow/prop-108x96", x: 1088, sortY: 376 }),
      expect.objectContaining({ materialKey: "windmill-meadow/prop-448x280", x: 576, sortY: 740 }),
      expect.objectContaining({ materialKey: "windmill-meadow/prop-112x88", x: 1248, sortY: 874 }),
    ]),
  );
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
