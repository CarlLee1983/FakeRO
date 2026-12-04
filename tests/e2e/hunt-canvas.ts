import type { Page } from "@playwright/test";
import type { HuntGround } from "../../src/domain/hunting-ground";
import type { Point } from "../../src/domain/meadow";
import { huntCameraScroll, huntViewport } from "../../src/game/hunt-camera";
import { hudRegion } from "./hud-sampler";

export async function pointOnCanvas(page: Page, { x, y }: Point): Promise<Point> {
  const point = await hudRegion(page, x, y);
  return { x: point.x, y: point.y };
}

export async function clickCanvas(page: Page, at: Point) {
  const { x, y } = await pointOnCanvas(page, at);
  await page.mouse.click(x, y);
}

export function worldToLogicalCanvas(
  world: Pick<HuntGround, "world">["world"],
  cameraAnchor: Point,
  worldPoint: Point,
): Point {
  const { scrollX, scrollY } = huntCameraScroll(world, cameraAnchor);
  return { x: worldPoint.x - scrollX, y: worldPoint.y - scrollY };
}

export function clickWorldPoint(
  page: Page,
  { world }: Pick<HuntGround, "world">,
  player: Point,
  destination: Point,
) {
  const point = worldToLogicalCanvas(world, player, destination);
  const clickAt = {
    x: Math.max(0, Math.min(huntViewport.width - 1, point.x)),
    y: Math.max(0, Math.min(huntViewport.height - 1, point.y)),
  };
  return clickCanvas(page, clickAt);
}
