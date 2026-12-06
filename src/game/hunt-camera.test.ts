import { describe, expect, test } from "vitest";
import { huntCameraBounds, huntCameraScroll, huntCameraView } from "./hunt-camera";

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

  test.each([
    { zoom: 1.5, width: 640, height: 360 },
    { zoom: 2, width: 480, height: 270 },
  ] as const)(
    "follows the player and clamps the visible area at $zoom×",
    ({ zoom, width, height }) => {
      const view = (x: number, y: number) =>
        huntCameraView(huntCameraScroll(world, { x, y }, zoom), zoom);
      expect(view(800, 600)).toEqual({
        x: 800 - width / 2,
        y: 600 - height / 2,
        width,
        height,
        zoom,
      });
      expect(view(-160, -160)).toEqual({ x: -160, y: -160, width, height, zoom });
      expect(view(1760, 1360)).toEqual({ x: 1760 - width, y: 1360 - height, width, height, zoom });
    },
  );
});
