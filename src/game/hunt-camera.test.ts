import { describe, expect, test } from "vitest";
import { huntCameraBounds, huntCameraScroll } from "./hunt-camera";

describe("huntCameraScroll", () => {
  const world = { width: 1600, height: 1200 };
  test("clamps to padded bounds at world corners", () => {
    expect(huntCameraBounds(world)).toEqual({ x: -160, y: -160, width: 1920, height: 1520 });
    expect(huntCameraScroll(world, { x: 0, y: 0 })).toEqual({ scrollX: -160, scrollY: -160 });
    expect(huntCameraScroll(world, { x: 1600, y: 1200 })).toEqual({ scrollX: 800, scrollY: 820 });
  });

  test("centers the player away from edges", () => {
    expect(huntCameraScroll(world, { x: 800, y: 600 })).toEqual({ scrollX: 320, scrollY: 330 });
  });
});
