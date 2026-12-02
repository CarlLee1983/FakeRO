import { expect, test } from "vitest";
import { meadow, type Point } from "../domain/meadow";
import { huntPlayerVelocity } from "./hunt-motion";

const stepSeconds = 1 / 60;

function stepFrom(center: Point, destination: Point, elapsed = stepSeconds): Point {
  const player = { active: true, body: { center, halfWidth: 13, halfHeight: 13 } };
  const velocity = huntPlayerVelocity(meadow, player, destination, elapsed);
  return { x: center.x + velocity.x * elapsed, y: center.y + velocity.y * elapsed };
}

test.each([
  ["西", { x: 200, y: 600 }, { x: 1130, y: 600 }],
  ["東", { x: 1130, y: 600 }, { x: 200, y: 600 }],
  ["北", { x: 800, y: 390 }, { x: 800, y: 800 }],
  ["南", { x: 800, y: 800 }, { x: 800, y: 390 }],
] as const)("從%s側往柱後移動會繞開立柱並到達目的地", (_, start, destination) => {
  let center: Point = start;
  let hitPillar = false;
  for (let frame = 0; frame < 360; frame += 1) {
    center = stepFrom(center, destination);
    // The meadow's central pillar spans (576, 460) to (1024, 740).
    hitPillar ||= center.x > 563 && center.x < 1037 && center.y > 447 && center.y < 753;
    if (center.x === destination.x && center.y === destination.y) break;
  }
  expect(hitPillar).toBe(false);
  expect(center).toEqual(destination);
});

test("追向靠牆的較小怪物時停在角色能站的牆邊", () => {
  const position = { x: 565, y: 600 };
  expect(stepFrom({ x: 561, y: 600 }, position)).toEqual({ x: 563, y: 600 });
});

test("單步的移動距離不超過目的地", () => {
  expect(stepFrom({ x: 200, y: 600 }, { x: 201, y: 602 }, 1 / 30)).toEqual({
    x: 201,
    y: 602,
  });
});

test("擦過立柱的路徑保留完整的角色碰撞框", () => {
  const start = { x: 500, y: 446.999 };
  const destination = { x: 1100, y: 447.001 };
  let center = start;
  let hitPillar = false;

  for (let frame = 0; frame < 240; frame += 1) {
    center = stepFrom(center, destination);
    hitPillar ||= center.x > 563 && center.x < 1037 && center.y > 447 && center.y < 753;
  }

  expect(hitPillar).toBe(false);
  expect(center).toEqual(destination);
});
