import { expect, test } from "vitest";
import { composePaperDoll } from "./paper-doll";

const bare = { appearances: {}, anchor: {} };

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
      { part: "body", frame: expectedFrame, offset: { x: 0, y: 0 }, order: 0, flipX },
    ]);
  },
);

test("帶了外觀與錨點時這一張仍只輸出身體層", () => {
  expect(
    composePaperDoll({
      appearances: { weapon: "one-hand-sword", head: "cap", shield: "buckler" },
      facing: "west",
      action: "idle",
      frame: 0,
      anchor: {
        hand: { x: 8, y: -24 },
        head: { x: 0, y: -40 },
        weaponAngle: 3,
        weaponInFront: false,
        shieldInFront: true,
      },
    }),
  ).toEqual([
    { part: "body", frame: "east/idle/0", offset: { x: 0, y: 0 }, order: 0, flipX: true },
  ]);
});
