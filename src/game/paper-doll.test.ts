import { expect, test } from "vitest";
import { composePaperDoll } from "./paper-doll";

const bare = { appearances: {}, anchor: {}, cel: { width: 61, height: 56 } };

const southSword = {
  appearances: { weapon: "one-hand-sword", head: "leather-cap", shield: "wooden-shield" },
  cel: { width: 61, height: 56 },
  anchor: {
    hand: { x: 20, y: 39 },
    head: { x: 35, y: 0 },
    weaponAngle: 2,
    weaponInFront: true,
    shieldInFront: true,
  },
} as const;

test.each([
  ["south", "idle", 1, "south/idle/1", false],
  ["east", "attack", 1, "east/attack/1", false],
  ["north", "death", 2, "north/death/2", false],
  ["southeast", "move", 3, "south-east/walk/3", false],
  ["northeast", "sit", 0, "north-east/sit/0", false],
  ["west", "move", 0, "east/walk/0", true],
  ["southwest", "attack", 2, "south-east/attack/2", true],
  ["northwest", "idle", 0, "north-east/idle/0", true],
] as const)(
  "朝%s做%s第 %i 格時只輸出身體層 %s，翻轉為 %s",
  (facing, action, frame, expectedFrame, flipX) => {
    expect(composePaperDoll({ ...bare, facing, action, frame })).toEqual([
      {
        part: "body",
        texture: "hero",
        frame: expectedFrame,
        offset: { x: 0, y: 0 },
        order: 0,
        flipX,
      },
    ]);
  },
);

test("正面武器、盾和頭飾按錨點疊上身體", () => {
  expect(composePaperDoll({ ...southSword, facing: "south", action: "idle", frame: 0 })).toEqual([
    {
      part: "body",
      texture: "hero",
      frame: "south/idle/0",
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: false,
    },
    {
      part: "weapon",
      texture: "one-hand-sword",
      frame: "2",
      offset: { x: -10.5, y: -16 },
      order: 1,
      flipX: false,
    },
    {
      part: "shield",
      texture: "wooden-shield",
      frame: "front",
      offset: { x: 10.5, y: -16 },
      order: 2,
      flipX: false,
    },
    {
      part: "head",
      texture: "leather-cap",
      frame: "front",
      offset: { x: 4.5, y: -55 },
      order: 3,
      flipX: false,
    },
  ]);
});

test("背面朝向時武器排在身體後面", () => {
  expect(
    composePaperDoll({
      appearances: { weapon: "one-hand-sword" },
      facing: "north",
      action: "idle",
      frame: 0,
      cel: { width: 61, height: 56 },
      anchor: {
        hand: { x: 18, y: 35 },
        weaponAngle: 6,
        weaponInFront: false,
      },
    }),
  ).toEqual([
    {
      part: "weapon",
      texture: "one-hand-sword",
      frame: "6",
      offset: { x: -12.5, y: -20 },
      order: -1,
      flipX: false,
    },
    {
      part: "body",
      texture: "hero",
      frame: "north/idle/0",
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: false,
    },
  ]);
});

test("往西時身體與武器的位移左右對調並一起翻轉", () => {
  expect(composePaperDoll({ ...southSword, facing: "west", action: "move", frame: 1 })).toEqual([
    {
      part: "body",
      texture: "hero",
      frame: "east/walk/1",
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: true,
    },
    {
      part: "weapon",
      texture: "one-hand-sword",
      frame: "2",
      offset: { x: 10.5, y: -16 },
      order: 1,
      flipX: true,
    },
    {
      part: "shield",
      texture: "wooden-shield",
      frame: "side",
      offset: { x: -10.5, y: -16 },
      order: 2,
      flipX: true,
    },
    {
      part: "head",
      texture: "leather-cap",
      frame: "side",
      offset: { x: -4.5, y: -55 },
      order: 3,
      flipX: true,
    },
  ]);
});

test.each([
  ["east", "side", 4.5, -55, false],
  ["southeast", "side", 4.5, -55, false],
  ["south", "front", 4.5, -55, false],
  ["southwest", "side", -4.5, -55, true],
  ["west", "side", -4.5, -55, true],
  ["northwest", "side", -4.5, -55, true],
  ["north", "back", 4.5, -55, false],
  ["northeast", "side", 4.5, -55, false],
] as const)("朝%s時頭飾使用%s視圖，位移為 (%s, %s)，翻轉為 %s", (facing, view, x, y, flipX) => {
  const [, ...overlays] = composePaperDoll({
    ...bare,
    appearances: { head: "leather-cap" },
    anchor: { head: { x: 35, y: 0 } },
    facing,
    action: "idle",
    frame: 0,
  });

  expect(overlays).toEqual([
    { part: "head", texture: "leather-cap", frame: view, offset: { x, y }, order: 3, flipX },
  ]);
});

test("坐姿只有頭部錨點，只輸出頭飾疊加層", () => {
  expect(
    composePaperDoll({
      ...southSword,
      anchor: { head: { x: 35, y: 8 } },
      facing: "south",
      action: "sit",
      frame: 0,
    }),
  ).toEqual([
    {
      part: "body",
      texture: "hero",
      frame: "south/sit/0",
      offset: { x: 0, y: 0 },
      order: 0,
      flipX: false,
    },
    {
      part: "head",
      texture: "leather-cap",
      frame: "front",
      offset: { x: 4.5, y: -47 },
      order: 3,
      flipX: false,
    },
  ]);
});

test("北向死亡格用背面視圖，盾和武器都排在身體後", () => {
  expect(
    composePaperDoll({
      ...southSword,
      anchor: { ...southSword.anchor, weaponAngle: 4, weaponInFront: false, shieldInFront: false },
      facing: "north",
      action: "death",
      frame: 2,
    }),
  ).toMatchObject([
    { part: "shield", frame: "back", offset: { x: 10.5, y: -16 }, order: -2 },
    { part: "weapon", frame: "4", order: -1 },
    { part: "body", frame: "north/death/2", order: 0 },
    { part: "head", frame: "back", order: 3 },
  ]);
});
