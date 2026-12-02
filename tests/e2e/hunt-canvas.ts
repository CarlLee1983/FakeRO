import type { Page } from "@playwright/test";
import type { HuntGround } from "../../src/domain/hunting-ground";
import type { Point } from "../../src/domain/meadow";

import { hudRegion } from "./hud-sampler";

export async function pointOnCanvas(page: Page, { x, y }: Point): Promise<Point> {
  const point = await hudRegion(page, x, y);
  return { x: point.x, y: point.y };
}

export async function clickCanvas(page: Page, at: Point) {
  const { x, y } = await pointOnCanvas(page, at);
  await page.mouse.click(x, y);
}

export function clickWorldPoint(
  page: Page,
  { world }: Pick<HuntGround, "world">,
  player: Point,
  destination: Point,
) {
  // The camera follows the player until its view reaches the map bounds.
  const left = Math.max(0, Math.min(player.x - 480, world.width - 960));
  const top = Math.max(0, Math.min(player.y - 270, world.height - 540));
  const point = { x: destination.x - left, y: destination.y - top };
  if (point.x < 0 || point.x >= 960 || point.y < 0 || point.y >= 540) {
    throw new Error(`目的地不在畫面內：${JSON.stringify({ player, destination, point })}`);
  }
  return clickCanvas(page, point);
}
