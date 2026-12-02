import { expect, test } from "vitest";
import { sweepCharge } from "./charge-sweep";

const from = { x: 100, y: 100 };
const to = { x: 260, y: 100 };
const monster = { halfWidth: 11, halfHeight: 9 };
const player = { center: { x: 193, y: 100 }, halfWidth: 13, halfHeight: 13 };
const world = { width: 400, height: 400 };

test.each([
  { left: 181, contact: "player", x: 169 },
  { left: 180, contact: "blocker", x: 169 },
  { left: 179, contact: "blocker", x: 168 },
] as const)(
  "衝鋒按碰撞體找最先接觸點，柱面 x=$left 時由 $contact 先攔下",
  ({ left, contact, x }) => {
    const obstacles = [{ x: left, y: 60, width: 20, height: 80 }];
    expect(sweepCharge(from, to, monster, player, { obstacles, world })).toEqual({
      position: { x, y: 100 },
      contact,
    });
  },
);

test("側移到碰撞體外後不會被衝鋒命中", () => {
  const moved = { ...player, center: { x: 193, y: 123 } };
  expect(sweepCharge(from, to, monster, moved, { obstacles: [], world })).toEqual({ position: to });
});
