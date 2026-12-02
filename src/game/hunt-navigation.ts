import { crossesInterior, type Rectangle } from "../domain/hunting-ground";
import type { Point } from "../domain/meadow";

export function routeWaypoint(
  obstacles: readonly Rectangle[],
  from: Point,
  destination: Point,
  halfWidth: number,
  halfHeight: number,
): Point {
  // Keep wall contact legal even when Arcade leaves a small rounding error.
  const padX = halfWidth - 0.01;
  const padY = halfHeight - 0.01;
  const barriers = obstacles.map(({ x, y, width, height }) => ({
    x: x - padX,
    y: y - padY,
    width: width + 2 * padX,
    height: height + 2 * padY,
  }));
  function clear(start: Point, end: Point): boolean {
    return barriers.every((area) => !crossesInterior(start, end, area));
  }

  if (clear(from, destination)) return destination;

  // The shortest clear path bends only at wall corners. Pad each waypoint
  // so Arcade can pass it cleanly between physics steps.
  const margin = 4;
  const corners = barriers.flatMap(({ x, y, width, height }) => [
    { x: x - margin, y: y - margin },
    { x: x + width + margin, y: y - margin },
    { x: x - margin, y: y + height + margin },
    { x: x + width + margin, y: y + height + margin },
  ]);
  const remaining = new Set([destination, ...corners]);
  const reached = new Map([[from, { distance: 0, waypoint: from }]]);
  let current = from;
  let route = { distance: 0, waypoint: from };
  while (current !== destination) {
    let nearest: { point: Point; distance: number; waypoint: Point } | undefined;
    for (const point of remaining) {
      const distance = route.distance + Math.hypot(point.x - current.x, point.y - current.y);
      let candidate = reached.get(point);
      if ((!candidate || distance < candidate.distance) && clear(current, point)) {
        candidate = { distance, waypoint: current === from ? point : route.waypoint };
        reached.set(point, candidate);
      }
      if (candidate && (!nearest || candidate.distance < nearest.distance)) {
        nearest = { point, ...candidate };
      }
    }
    if (!nearest) return destination;
    current = nearest.point;
    route = nearest;
    remaining.delete(current);
  }

  return route.waypoint;
}
