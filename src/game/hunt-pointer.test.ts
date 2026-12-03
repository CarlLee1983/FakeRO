import { expect, test } from "vitest";
import { meadow, type Point, ratTail } from "../domain/meadow";
import { resolveHuntPointer, type VisualBounds } from "./hunt-pointer";

function bodyAt(center: Point, halfWidth = 13, halfHeight = 13) {
  return { active: true, body: { center, halfWidth, halfHeight } };
}

const player = bodyAt(meadow.arrival);

test("點在界外時把目的地修正到角色整個身體都能站在界內的位置", () => {
  expect(resolveHuntPointer(meadow, player, new Map(), { x: -30, y: 1300 })).toEqual({
    moveTo: { x: 13, y: 1187 },
  });
});

test("點進立柱時走到離點擊最近且不與立柱重疊的位置", () => {
  expect(resolveHuntPointer(meadow, player, new Map(), { x: 800, y: 475 })).toEqual({
    moveTo: { x: 800, y: 447 },
  });
});

test("怪物的點擊邊距重疊時鎖定離游標最近的怪物", () => {
  const monsters = new Map([
    [1, bodyAt({ x: 394, y: 200 }, 11, 9)],
    [2, bodyAt({ x: 422, y: 201 }, 11, 9)],
    [3, { ...bodyAt({ x: 410, y: 200 }, 11, 9), active: false }],
  ]);

  expect(resolveHuntPointer(meadow, player, monsters, { x: 410, y: 200 })).toEqual({
    lockTarget: 2,
  });
});

test("按住左鍵跟隨時經過怪物仍只更新地面目的地", () => {
  const point = { x: 410, y: 200 };
  const monsters = new Map([[1, bodyAt(point, 11, 9)]]);

  expect(resolveHuntPointer(meadow, player, monsters, point, "follow")).toEqual({
    moveTo: point,
  });
});

test("點到怪物命中邊距內露出的掉落物時走向該點", () => {
  const point = { x: 412.5, y: 200 };
  const monsters = new Map([[1, bodyAt({ x: 400, y: 200 }, 11, 9)]]);
  const drops = [
    { item: { category: "material" as const, ...ratTail }, position: { x: 419, y: 200 } },
  ];

  expect(resolveHuntPointer(meadow, player, monsters, point, "click", drops)).toEqual({
    moveTo: point,
  });
});

test("點到礦甲蟲捲縮時在碰撞框角落露出的掉落物，會走向該點", () => {
  const point = { x: 408, y: 206 };
  const monsters = new Map([[1, bodyAt({ x: 400, y: 200 }, 11, 9)]]);
  const drops = [{ item: { category: "material" as const, ...ratTail }, position: point }];

  expect(resolveHuntPointer(meadow, player, monsters, point, "click", drops)).toEqual({
    lockTarget: 1,
  });
  expect(
    resolveHuntPointer(meadow, player, monsters, point, "click", drops, (id) => id === 1),
  ).toEqual({
    moveTo: point,
  });
});

test("點擊邊距內能鎖定活怪，越過邊距或點到屍體則走向該點", () => {
  const inside = { x: 410, y: 183 };
  const outside = { x: 410, y: 182 };
  const monster = bodyAt({ x: 410, y: 200 }, 11, 9);
  const living = new Map([[1, monster]]);
  const defeated = new Map([[1, { ...monster, active: false }]]);

  expect(resolveHuntPointer(meadow, player, living, inside)).toEqual({
    lockTarget: 1,
  });
  expect(resolveHuntPointer(meadow, player, living, outside)).toEqual({
    moveTo: outside,
  });
  expect(resolveHuntPointer(meadow, player, defeated, inside)).toEqual({
    moveTo: inside,
  });
});

// --- 視覺邊界對齊測試（#120）---
// 草鼠 atlas 35×38px，pivot y = 37/38 ≈ 0.9737
// 腳底 = body.center；圖由腳底往上延伸 37px，腳底以下 1px
// halfWidth = 17.5，topOffset = 37，bottomOffset = 1
// 加 8px 邊距後命中範圍：x ∈ [±25.5]，y ∈ [-45, +9]（相對腳底）

function grassRatBody(center: Point) {
  return {
    active: true,
    body: { center, halfWidth: 11, halfHeight: 9 },
  };
}

// 草鼠視覺邊界：35×38，pivot y=37/38 → topOffset=37, bottomOffset=1
const grassRatVb: VisualBounds = { halfWidth: 17.5, topOffset: 37, bottomOffset: 1 };

function withGrassRatBounds(id: number): ReadonlyMap<number, VisualBounds> {
  return new Map([[id, grassRatVb]]);
}

test("點草鼠頭部（腳底上方 23px）鎖定草鼠", () => {
  // 舊邏輯：body center ± (halfHeight+pad) = 200±17，y=177 在範圍外 → 落空（#120 的 bug）
  // 新邏輯：y=177，dy=-23，-(topOffset+pad)=-45 ≤ -23 ≤ bottomOffset+pad=9 → 命中
  const feet = { x: 400, y: 200 };
  const monsters = new Map([[1, grassRatBody(feet)]]);
  const vb = withGrassRatBounds(1);
  const head = { x: 400, y: 177 };

  expect(resolveHuntPointer(meadow, player, monsters, head, "click", [], undefined, vb)).toEqual({
    lockTarget: 1,
  });
});

test("點草鼠圖像視覺中心（腳底上方 18.5px）鎖定草鼠", () => {
  // 視覺中心 = 腳底 - topOffset/2 = 200 - 18.5 = 181.5 → dy=-18.5，在命中範圍內
  const feet = { x: 400, y: 200 };
  const monsters = new Map([[1, grassRatBody(feet)]]);
  const vb = withGrassRatBounds(1);
  const visualCenter = { x: 400, y: 181.5 };

  expect(
    resolveHuntPointer(meadow, player, monsters, visualCenter, "click", [], undefined, vb),
  ).toEqual({ lockTarget: 1 });
});

test("點草鼠腳下 15px 空地不鎖定草鼠", () => {
  // dy=15，bottomOffset+pad=9；15 > 9 → 落空，走向地面
  const feet = { x: 400, y: 200 };
  const monsters = new Map([[1, grassRatBody(feet)]]);
  const vb = withGrassRatBounds(1);
  const ground = { x: 400, y: 215 };

  expect(resolveHuntPointer(meadow, player, monsters, ground, "click", [], undefined, vb)).toEqual({
    moveTo: ground,
  });
});

test("視覺邊距邊界：腳底上方 45px 命中，46px 落空", () => {
  // -(topOffset+pad) = -45；dy=-45 恰好在邊界上（命中），dy=-46 在外（落空）
  const feet = { x: 400, y: 200 };
  const monsters = new Map([[1, grassRatBody(feet)]]);
  const vb = withGrassRatBounds(1);

  expect(
    resolveHuntPointer(meadow, player, monsters, { x: 400, y: 155 }, "click", [], undefined, vb),
  ).toEqual({ lockTarget: 1 });
  expect(
    resolveHuntPointer(meadow, player, monsters, { x: 400, y: 154 }, "click", [], undefined, vb),
  ).toEqual({ moveTo: { x: 400, y: 154 } });
});

test("視覺邊界重疊時仍鎖定離游標最近的怪物", () => {
  // 兩隻草鼠腳底相近，各提供視覺邊界；點擊位置偏向 id=2
  const monsters = new Map([
    [1, grassRatBody({ x: 390, y: 200 })],
    [2, grassRatBody({ x: 418, y: 200 })],
  ]);
  const vb = new Map<number, VisualBounds>([
    [1, grassRatVb],
    [2, grassRatVb],
  ]);
  // 點 (412, 185)：在兩隻草鼠的視覺邊界內；距離 id=2 更近
  expect(
    resolveHuntPointer(meadow, player, monsters, { x: 412, y: 185 }, "click", [], undefined, vb),
  ).toEqual({ lockTarget: 2 });
});

test("捲縮怪物有掉落物時仍用 isOverCurledMonster（視覺邊界存在但不介入）", () => {
  // overDrop && isCurled → 走 isOverCurledMonster，與視覺邊界無關 (#120 保留既有行為)
  const point = { x: 408, y: 206 };
  const monsters = new Map([[1, grassRatBody({ x: 400, y: 200 })]]);
  const drops = [{ item: { category: "material" as const, ...ratTail }, position: point }];
  const vb = withGrassRatBounds(1);

  // 捲縮中：isOverCurledMonster(dx=8,dy=6) → hypot(8/9.5, 6/7.5)≈1.08 > 1 → 落空
  expect(
    resolveHuntPointer(meadow, player, monsters, point, "click", drops, (id) => id === 1, vb),
  ).toEqual({ moveTo: point });
});
