import type { Point } from "../domain/meadow";

export const meadowWalls = [
  { x: 576, y: 460, width: 448, height: 280 },
  { x: 1248, y: 786, width: 112, height: 88 },
  { x: 1088, y: 280, width: 108, height: 96 },
];

function crossingTimes(start: number, end: number, min: number, max: number): [number, number] {
  if (start === end) {
    return start > min && start < max ? [-Infinity, Infinity] : [Infinity, -Infinity];
  }
  const first = (min - start) / (end - start);
  const last = (max - start) / (end - start);
  return [Math.min(first, last), Math.max(first, last)];
}

export function meadowReturnWaypoint(
  from: Point,
  destination: Point,
  halfWidth: number,
  halfHeight: number,
): Point {
  const barriers = meadowWalls.map(({ x, y, width, height }) => ({
    // Keep wall contact legal even when Arcade leaves a small rounding error.
    left: x - halfWidth + 0.01,
    right: x + width + halfWidth - 0.01,
    top: y - halfHeight + 0.01,
    bottom: y + height + halfHeight - 0.01,
  }));
  function clear(start: Point, end: Point): boolean {
    return barriers.every(({ left, right, top, bottom }) => {
      const [enterX, leaveX] = crossingTimes(start.x, end.x, left, right);
      const [enterY, leaveY] = crossingTimes(start.y, end.y, top, bottom);
      return Math.max(0, enterX, enterY) >= Math.min(1, leaveX, leaveY);
    });
  }

  if (clear(from, destination)) return destination;

  // The shortest clear path bends only at wall corners. Pad each waypoint
  // so Arcade can pass it cleanly between physics steps.
  const margin = 4;
  const corners = barriers.flatMap(({ left, right, top, bottom }) => [
    { x: left - margin, y: top - margin },
    { x: right + margin, y: top - margin },
    { x: left - margin, y: bottom + margin },
    { x: right + margin, y: bottom + margin },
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
