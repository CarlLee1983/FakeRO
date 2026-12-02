import { crossesInterior, type HuntGround, type Rectangle } from "../domain/hunting-ground";
import type { Point } from "../domain/meadow";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function expand({ x, y, width, height }: Rectangle, padX: number, padY: number): Rectangle {
  return { x: x - padX, y: y - padY, width: width + 2 * padX, height: height + 2 * padY };
}

function playerBounds(ground: HuntGround, halfWidth: number, halfHeight: number): Rectangle {
  return {
    x: halfWidth,
    y: halfHeight,
    width: ground.world.width - 2 * halfWidth,
    height: ground.world.height - 2 * halfHeight,
  };
}

function clampPoint(point: Point, bounds: Rectangle): Point {
  return {
    x: clamp(point.x, bounds.x, bounds.x + bounds.width),
    y: clamp(point.y, bounds.y, bounds.y + bounds.height),
  };
}

export function standablePoint(
  ground: HuntGround,
  point: Point,
  halfWidth: number,
  halfHeight: number,
): Point {
  const bounds = playerBounds(ground, halfWidth, halfHeight);
  const barriers = ground.obstacles.map((area) => expand(area, halfWidth, halfHeight));
  return closestStandablePoint(point, bounds, barriers, ground.arrival);
}

function closestStandablePoint(
  point: Point,
  bounds: Rectangle,
  barriers: readonly Rectangle[],
  fallback: Point,
): Point {
  const bounded = clampPoint(point, bounds);
  const standable = (candidate: Point) =>
    !barriers.some((area) => crossesInterior(candidate, candidate, area));
  if (standable(bounded)) return bounded;

  // The nearest legal point lies along an edge or at an intersection of edges.
  const { x: left, y: top } = bounds;
  const right = left + bounds.width;
  const bottom = top + bounds.height;
  const xs = [bounded.x, left, right];
  const ys = [bounded.y, top, bottom];
  for (const { x, y, width, height } of barriers) {
    xs.push(clamp(x, left, right), clamp(x + width, left, right));
    ys.push(clamp(y, top, bottom), clamp(y + height, top, bottom));
  }

  let nearest = fallback;
  let distance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const nextDistance = Math.hypot(x - point.x, y - point.y);
      if (nextDistance < distance && standable({ x, y })) {
        nearest = { x, y };
        distance = nextDistance;
      }
    }
  }
  return nearest;
}

export function routePlayerWaypoint(
  ground: HuntGround,
  from: Point,
  destination: Point,
  halfWidth: number,
  halfHeight: number,
): Point {
  const bounds = playerBounds(ground, halfWidth, halfHeight);
  const barriers = ground.obstacles.map((area) => expand(area, halfWidth, halfHeight));
  const start = closestStandablePoint(from, bounds, barriers, ground.arrival);
  const target = closestStandablePoint(destination, bounds, barriers, ground.arrival);
  return findWaypoint(barriers, start, target, bounds) ?? start;
}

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
  const barriers = obstacles.map((area) => expand(area, padX, padY));
  return findWaypoint(barriers, from, destination) ?? destination;
}

function findWaypoint(
  barriers: readonly Rectangle[],
  from: Point,
  destination: Point,
  bounds?: Rectangle,
): Point | undefined {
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
  const remaining = new Set([
    destination,
    ...(bounds ? corners.map((corner) => clampPoint(corner, bounds)) : corners),
  ]);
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
    if (!nearest) return undefined;
    current = nearest.point;
    route = nearest;
    remaining.delete(current);
  }

  return route.waypoint;
}
