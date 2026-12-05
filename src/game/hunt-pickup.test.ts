import { expect, test } from "vitest";
import type { GroundDrop } from "../domain/hunt";
import { redPotion } from "../domain/items";
import { meadow } from "../domain/meadow";
import { nearestGroundDrop, pickupDestination } from "./hunt-pickup";

const player = { x: 100, y: 100 };
function drop(x: number, y: number): GroundDrop {
  return {
    position: { x, y },
    item: { category: "consumable", id: redPotion.id, name: redPotion.name },
  };
}

test("拾取鍵只選三格內最近的一件", () => {
  const nearest = drop(130, 100);
  const outside = drop(197, 100);
  expect(nearestGroundDrop(player, [outside, drop(140, 110), nearest])).toBe(nearest);
  expect(nearestGroundDrop(player, [outside])).toBeUndefined();
});

test("完整隔牆阻斷拾取，開放地面仍能走近", () => {
  const target = drop(150, 100);
  const ground = { ...meadow, world: { width: 200, height: 200 }, pickupRadius: 20 };
  expect(
    pickupDestination(
      { ...ground, obstacles: [{ x: 120, y: 0, width: 10, height: 200 }] },
      player,
      target,
      13,
      13,
    ),
  ).toBeUndefined();
  expect(pickupDestination({ ...ground, obstacles: [] }, player, target, 13, 13)).toEqual(
    target.position,
  );
});
