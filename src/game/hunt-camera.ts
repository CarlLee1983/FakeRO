import type { Point } from "../domain/meadow";

/** Hunt viewport in logical pixels. */
export const huntViewport = { width: 960, height: 540 } as const;

/** How far past the walkable world the hunt camera may scroll (ADR 0005). */
export const huntCameraBorderPx = 160;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function huntCameraBounds(world: { width: number; height: number }) {
  const pad = huntCameraBorderPx;
  return { x: -pad, y: -pad, width: world.width + 2 * pad, height: world.height + 2 * pad };
}

/** Scroll position when the camera centers on the player, clamped to hunt camera bounds. */
export function huntCameraScroll(
  world: { width: number; height: number },
  player: Point,
): { scrollX: number; scrollY: number } {
  const { x, y, width, height } = huntCameraBounds(world);
  return {
    scrollX: clamp(player.x - huntViewport.width / 2, x, x + width - huntViewport.width),
    scrollY: clamp(player.y - huntViewport.height / 2, y, y + height - huntViewport.height),
  };
}
