import { expect, test } from "vitest";
import { meadow } from "../domain/meadow";
import { routeWaypoint } from "./hunt-navigation";

test("東側刺蜂從牆南側回補生區時沿牆角繞行", () => {
  const home = { x: 1350, y: 500 };
  const start = { x: 1350, y: 1000 };
  const first = routeWaypoint(meadow.obstacles, start, home, 13, 9);
  expect(first.x).toBeGreaterThan(1373);
  expect(first.y).toBeGreaterThan(883);
  const second = routeWaypoint(meadow.obstacles, first, home, 13, 9);
  expect(second.x).toBeGreaterThan(1373);
  expect(second.y).toBeLessThan(777);
  expect(routeWaypoint(meadow.obstacles, second, home, 13, 9)).toEqual(home);
});
