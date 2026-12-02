import { expect, test } from "vitest";
import { meadow, type Point, ratTail } from "../domain/meadow";
import { resolveHuntPointer } from "./hunt-pointer";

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
    resolveHuntPointer(
      meadow,
      player,
      monsters,
      point,
      "click",
      drops,
      undefined,
      (id) => id === 1,
    ),
  ).toEqual({
    moveTo: point,
  });
});

test("精靈超出點擊邊距的部分可以鎖定，掉落物優先且屍體不可鎖定", () => {
  const point = { x: 410, y: 177 };
  const monster = bodyAt({ x: 410, y: 200 }, 11, 9);
  const living = new Map([[1, monster]]);
  const defeated = new Map([[1, { ...monster, active: false }]]);
  const drop = { item: { category: "material" as const, ...ratTail }, position: point };
  const hitsSprite = () => true;

  expect(resolveHuntPointer(meadow, player, living, point, "click", [], hitsSprite)).toEqual({
    lockTarget: 1,
  });
  expect(resolveHuntPointer(meadow, player, living, point, "click", [drop], hitsSprite)).toEqual({
    moveTo: point,
  });
  expect(resolveHuntPointer(meadow, player, defeated, point, "click", [], hitsSprite)).toEqual({
    moveTo: point,
  });
});
