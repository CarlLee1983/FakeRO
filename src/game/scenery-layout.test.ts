import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { readImage } from "../cli/art/images";
import type { Rectangle } from "../domain/hunting-ground";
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
  const { width, height, data } = image;
  const offsetAt = (x: number, y: number) => (y - road.y) * width + x - road.x;
  const alpha = (offset: number) => data[offset * 4 + 3];
  const entrance = offsetAt(-154, 600);
  expect(alpha(entrance)).toBe(255);

  const connected = new Uint8Array(width * height);
  const pending = [entrance];
  connected[entrance] = 1;
  for (const offset of pending) {
    const x = offset % width;
    const y = Math.floor(offset / width);
    for (const [px, py] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ] as const) {
      if (px < 0 || px >= width || py < 0 || py >= height) continue;
      const neighbor = py * width + px;
      if (connected[neighbor] || alpha(neighbor) !== 255) continue;
      connected[neighbor] = 1;
      pending.push(neighbor);
    }
  }

  for (const [x, y] of [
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
    expect(connected[offsetAt(x, y)], `西側入口應連通 (${x}, ${y})`).toBe(1);
  }
  expect(alpha(offsetAt(560, 600))).toBe(0);
  expect(alpha(offsetAt(792, 600))).toBe(0);
});

test("入口至岩丘的地表覆蓋安全區與雙岔路，路牌留在入口", async () => {
  const fragments = buildScenery(meadow, meadowData);
  expect(fragments).toEqual(
    expect.arrayContaining([
      {
        materialKey: "windmill-meadow/overlay-entrance",
        x: -1,
        y: 231,
        width: 1120,
        height: 720,
        layer: "flat",
        sortY: Number.NEGATIVE_INFINITY,
      },
      {
        materialKey: "windmill-meadow/decoration-road-sign",
        x: 276,
        y: 523,
        width: 30,
        height: 26,
        layer: "flat",
        sortY: Number.NEGATIVE_INFINITY,
      },
    ]),
  );
  const image = await readImage(
    fileURLToPath(
      new URL("../../assets/art/terrain/windmill-meadow/overlay-entrance.png", import.meta.url),
    ),
  );
  expect(image).toMatchObject({ width: 1120, height: 720 });
  const outlined = image.data.some(
    (red, offset, rgba) =>
      offset % 4 === 0 &&
      red === 0x22 &&
      rgba[offset + 1] === 0x0b &&
      rgba[offset + 2] === 0x20 &&
      rgba[offset + 3] === 0xff,
  );
  expect(outlined).toBe(false);
  for (const [x, y] of [
    [200, 600],
    [480, 600],
    [720, 360],
    [680, 840],
  ] as const) {
    const offset = ((y - 231) * image.width + x + 1) * 4;
    expect(image.data[offset + 3], `地表在 (${x}, ${y}) 未覆蓋`).toBe(255);
  }
});

function overlaps(a: Rectangle, b: Rectangle) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

test("可走範圍內的直立外觀都由既有障礙物支撐", () => {
  const fragments = buildScenery(meadow, meadowData);
  const walkable = { x: 0, y: 0, ...meadow.world };
  const upright = fragments.filter(
    (fragment) => fragment.layer === "upright" && overlaps(fragment, walkable),
  );
  expect(upright.map(({ x, y, width, height }) => ({ x, y, width, height }))).toEqual(
    expect.arrayContaining([...meadow.obstacles]),
  );
  expect(upright).toHaveLength(meadow.obstacles.length);
});

test("矮裝飾物散佈在草地，不蓋住小路、入口或障礙物腳底", async () => {
  const fragments = buildScenery(meadow, meadowData);
  const scatter = fragments.filter(({ materialKey }) =>
    materialKey.includes("/decoration-scatter-"),
  );
  const materials = new Set(scatter.map(({ materialKey }) => materialKey));
  expect(materials).toEqual(
    new Set([
      "windmill-meadow/decoration-scatter-grass",
      "windmill-meadow/decoration-scatter-flowers-gold",
      "windmill-meadow/decoration-scatter-flowers-coral",
      "windmill-meadow/decoration-scatter-gravel",
      "windmill-meadow/decoration-scatter-mushrooms",
    ]),
  );
  const road = fragments.find(({ materialKey }) => materialKey === "windmill-meadow/overlay-road");
  if (!road) throw new Error("風車草原缺少小路");
  const image = await readImage(
    fileURLToPath(new URL(`../../assets/art/terrain/${road.materialKey}.png`, import.meta.url)),
  );
  for (const material of materials) {
    const texture = await readImage(
      fileURLToPath(new URL(`../../assets/art/terrain/${material}.png`, import.meta.url)),
    );
    expect(scatter.find(({ materialKey }) => materialKey === material)).toMatchObject({
      width: texture.width,
      height: texture.height,
    });
  }
  for (const fragment of scatter) {
    const { x, y, width, height } = fragment;
    expect(fragment.layer).toBe("flat");
    expect(fragment.sortY).toBe(Number.NEGATIVE_INFINITY);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(meadow.world.width);
    expect(y + height).toBeLessThanOrEqual(meadow.world.height);
    for (const blocked of [meadow.entrance, ...meadow.obstacles]) {
      expect(overlaps(fragment, blocked), `佈景 ${x},${y}`).toBe(false);
    }
    for (let px = Math.max(x, road.x); px < Math.min(x + width, road.x + road.width); px++) {
      for (let py = Math.max(y, road.y); py < Math.min(y + height, road.y + road.height); py++) {
        const alpha = image.data[((py - road.y) * image.width + px - road.x) * 4 + 3];
        if (alpha) throw new Error(`佈景 ${x},${y} 蓋住小路像素 ${px},${py}`);
      }
    }
  }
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

test("中央岩丘的近路岩壁與南側岩腳貼近既有碰撞邊界", async () => {
  const { width, height } = meadow.obstacles[0];
  const art = await readImage(
    fileURLToPath(
      new URL("../../assets/art/terrain/windmill-meadow/prop-448x280.png", import.meta.url),
    ),
  );
  expect(art.width).toBe(width);
  const opaque = (x: number, y: number) => art.data[(y * art.width + x) * 4 + 3] === 255;
  const footTop = art.height - height;
  // The branches run west and south of the hill. Check short slices facing those routes
  // so several deep recesses cannot suggest another route across the blocked area.
  for (const y of [footTop + 108, footTop + 152, footTop + 195]) {
    expect(Array.from({ length: 32 }, (_, x) => x).some((x) => opaque(x, y))).toBe(true);
  }
  for (const x of [56, 176, 280, 392]) {
    expect(Array.from({ length: 16 }, (_, i) => art.height - 1 - i).some((y) => opaque(x, y))).toBe(
      true,
    );
  }
  // Keep the exposed rear shoulder organic and prevent the previous full rectangular slab.
  expect(opaque(4, footTop + 4)).toBe(false);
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
