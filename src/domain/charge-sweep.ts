import type { HuntGround, Rectangle } from "./hunting-ground";
import type { Point } from "./meadow";

export interface BodyExtents {
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export interface BodyMotion extends BodyExtents {
  readonly from: Point;
  readonly to: Point;
  /** Displacement produced by the fixed step before walls or world bounds clamp it. */
  readonly unclippedDelta?: Point;
}

type ChargeStep = { readonly position: Point } & (
  | { readonly contact?: undefined }
  | { readonly contact: "blocker" }
  | { readonly contact: "player"; readonly playerAtContact: Point }
);

function axisTimes(
  start: number,
  delta: number,
  min: number,
  max: number,
): readonly [number, number] {
  if (delta === 0) {
    // A body moving parallel to a face may slide along it.
    return start > min && start < max ? [-Infinity, Infinity] : [Infinity, -Infinity];
  }
  const first = (min - start) / delta;
  const last = (max - start) / delta;
  return [Math.min(first, last), Math.max(first, last)];
}

function contactTime(
  from: Point,
  delta: Point,
  { x, y, width, height }: Rectangle,
  { halfWidth, halfHeight }: BodyExtents,
): number {
  // Expand the target by the charging body's half extents to sweep its center.
  const [enterX, leaveX] = axisTimes(from.x, delta.x, x - halfWidth, x + width + halfWidth);
  const [enterY, leaveY] = axisTimes(from.y, delta.y, y - halfHeight, y + height + halfHeight);
  const enter = Math.max(0, enterX, enterY);
  const leave = Math.min(leaveX, leaveY);
  return enter <= 1 && enter <= leave && leave > 0 ? enter : Infinity;
}

function boundaryTime(start: number, delta: number, min: number, max: number): number {
  if (delta === 0) return Infinity;
  const elapsed = ((delta > 0 ? max : min) - start) / delta;
  return elapsed <= 1 ? Math.max(0, elapsed) : Infinity;
}

function axisMotion(from: number, to: number, unclippedDelta: number | undefined) {
  const moved = to - from;
  if (unclippedDelta) {
    const stop = moved / unclippedDelta;
    if (stop >= 0 && stop < 1) return { delta: unclippedDelta, stop };
  }
  return { delta: moved, stop: 1 };
}

function resolveBodyMotion(player: BodyMotion) {
  const x = axisMotion(player.from.x, player.to.x, player.unclippedDelta?.x);
  const y = axisMotion(player.from.y, player.to.y, player.unclippedDelta?.y);
  return {
    axisStops: [Math.min(x.stop, y.stop), Math.max(x.stop, y.stop)],
    at: (time: number): Point => ({
      x: player.from.x + x.delta * Math.min(time, x.stop),
      y: player.from.y + y.delta * Math.min(time, y.stop),
    }),
  };
}

export function positionAtFraction(motion: BodyMotion, fraction: number): Point {
  return resolveBodyMotion(motion).at(fraction);
}

export function sweepCharge(
  from: Point,
  to: Point,
  monster: BodyExtents,
  player: BodyMotion,
  ground: Pick<HuntGround, "obstacles" | "world">,
  interval = { start: 0, end: 1 },
): ChargeStep {
  const motion = resolveBodyMotion(player);

  // A blocked axis stops early while the other axis keeps moving. Clip these
  // intervals again to the portion of the physics step when the charge is active.
  const stops = new Set([...motion.axisStops, interval.end]);
  let segmentStart = interval.start;
  let chargeFrom = from;
  for (const segmentEnd of stops) {
    if (segmentEnd <= segmentStart || segmentEnd > interval.end) continue;
    const fraction = (segmentEnd - interval.start) / (interval.end - interval.start);
    const chargeTo = {
      x: from.x + (to.x - from.x) * fraction,
      y: from.y + (to.y - from.y) * fraction,
    };
    const step = sweepChargeSegment(
      chargeFrom,
      chargeTo,
      monster,
      { ...player, from: motion.at(segmentStart), to: motion.at(segmentEnd) },
      ground,
    );
    if (step.contact) return step;
    segmentStart = segmentEnd;
    chargeFrom = chargeTo;
  }
  return { position: to };
}

function firstBodyBlocker(
  from: Point,
  delta: Point,
  body: BodyExtents,
  { obstacles, world }: Pick<HuntGround, "obstacles" | "world">,
): number {
  const { halfWidth, halfHeight } = body;
  let blockerTime = Math.min(
    boundaryTime(from.x, delta.x, halfWidth, world.width - halfWidth),
    boundaryTime(from.y, delta.y, halfHeight, world.height - halfHeight),
  );
  for (const obstacle of obstacles) {
    blockerTime = Math.min(blockerTime, contactTime(from, delta, obstacle, body));
  }

  return blockerTime;
}

export function clipBodyTravel(
  from: Point,
  to: Point,
  body: BodyExtents,
  ground: Pick<HuntGround, "obstacles" | "world">,
): Point {
  const delta = { x: to.x - from.x, y: to.y - from.y };
  const reach = Math.min(1, firstBodyBlocker(from, delta, body, ground));
  return { x: from.x + delta.x * reach, y: from.y + delta.y * reach };
}

function sweepChargeSegment(
  from: Point,
  to: Point,
  monster: BodyExtents,
  player: BodyMotion,
  ground: Pick<HuntGround, "obstacles" | "world">,
): ChargeStep {
  const delta = { x: to.x - from.x, y: to.y - from.y };
  const blockerTime = firstBodyBlocker(from, delta, monster, ground);

  const playerDelta = { x: player.to.x - player.from.x, y: player.to.y - player.from.y };
  const playerTime = contactTime(
    from,
    { x: delta.x - playerDelta.x, y: delta.y - playerDelta.y },
    {
      x: player.from.x - player.halfWidth,
      y: player.from.y - player.halfHeight,
      width: 2 * player.halfWidth,
      height: 2 * player.halfHeight,
    },
    monster,
  );

  const elapsed = Math.min(blockerTime, playerTime);
  if (!Number.isFinite(elapsed)) return { position: to };
  const position = { x: from.x + delta.x * elapsed, y: from.y + delta.y * elapsed };
  if (blockerTime <= playerTime) return { position, contact: "blocker" };
  return {
    position,
    contact: "player",
    playerAtContact: {
      x: player.from.x + playerDelta.x * elapsed,
      y: player.from.y + playerDelta.y * elapsed,
    },
  };
}
