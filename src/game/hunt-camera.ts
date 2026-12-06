import type { Point } from "../domain/meadow";

/** Hunt viewport in logical pixels. */
export const huntViewport = { width: 960, height: 540 } as const;

export const huntCameraZooms = [1, 1.5, 2] as const;
export type HuntCameraZoom = (typeof huntCameraZooms)[number];

/** How far past the walkable world the hunt camera may scroll (ADR 0005). */
export const huntCameraBorderPx = 160;

interface CameraScroll {
  readonly scrollX: number;
  readonly scrollY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function huntCameraBounds(world: { width: number; height: number }) {
  const pad = huntCameraBorderPx;
  return { x: -pad, y: -pad, width: world.width + 2 * pad, height: world.height + 2 * pad };
}

/** Scroll position when the camera centers on the player, clamped to hunt camera bounds. */
export function huntCameraScroll(
  world: { width: number; height: number },
  player: Point,
  zoom: HuntCameraZoom = 1,
): CameraScroll {
  const { x, y, width, height } = huntCameraBounds(world);
  const viewOffset = huntCameraView({ scrollX: 0, scrollY: 0 }, zoom);
  const minX = x - viewOffset.x;
  const minY = y - viewOffset.y;
  return {
    scrollX: clamp(player.x - huntViewport.width / 2, minX, minX + width - viewOffset.width),
    scrollY: clamp(player.y - huntViewport.height / 2, minY, minY + height - viewOffset.height),
  };
}

/** Phaser zooms around the viewport center, shifting the visible world origin from scroll. */
export function huntCameraView({ scrollX, scrollY }: CameraScroll, zoom: HuntCameraZoom) {
  const width = huntViewport.width / zoom;
  const height = huntViewport.height / zoom;
  return {
    x: scrollX + (huntViewport.width - width) / 2,
    y: scrollY + (huntViewport.height - height) / 2,
    width,
    height,
    zoom,
  };
}
