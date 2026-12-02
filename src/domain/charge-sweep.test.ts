import { expect, test } from "vitest";
import { sweepCharge } from "./charge-sweep";

const from = { x: 100, y: 100 };
const to = { x: 260, y: 100 };
const monster = { halfWidth: 11, halfHeight: 9 };
const playerCenter = { x: 193, y: 100 };
const player = { from: playerCenter, to: playerCenter, halfWidth: 13, halfHeight: 13 };
const world = { width: 400, height: 400 };

test.each([
  { left: 181, contact: "player", x: 169 },
  { left: 180, contact: "blocker", x: 169 },
  { left: 179, contact: "blocker", x: 168 },
] as const)(
  "衝鋒按碰撞體找最先接觸點，柱面 x=$left 時由 $contact 先攔下",
  ({ left, contact, x }) => {
    const obstacles = [{ x: left, y: 60, width: 20, height: 80 }];
    expect(sweepCharge(from, to, monster, player, { obstacles, world })).toEqual({
      position: { x, y: 100 },
      contact,
      ...(contact === "player" ? { playerAtContact: playerCenter } : {}),
    });
  },
);

test("側移到碰撞體外後不會被衝鋒命中", () => {
  const side = { x: 193, y: 123 };
  const moved = { ...player, from: side, to: side };
  expect(sweepCharge(from, to, monster, moved, { obstacles: [], world })).toEqual({ position: to });
});

test.each([
  { playerX: 807, beetleY: 755.5, start: 0, end: 1, stop: 786.666667, hit: false },
  { playerX: 808, beetleY: 754.5, start: 0, end: 1, stop: 782.879959, hit: true },
  { playerX: 808, beetleY: 754.5, start: 0, end: 0.4, stop: 782.666667, hit: false },
  { playerX: 808, beetleY: 754.5, start: 0.4, end: 1, stop: 782.133265, hit: true },
])(
  "貼柱滑行依衝鋒的有效區間 $start–$end 判定（$playerX／$beetleY）",
  ({ playerX, beetleY, start, end, stop, hit }) => {
    const diagonal = 220 / Math.SQRT2 / 60;
    const slidingPlayer = {
      from: { x: playerX, y: 734 },
      to: { x: playerX - diagonal, y: 733 },
      unclippedDelta: { x: -diagonal, y: -diagonal },
      halfWidth: 13,
      halfHeight: 13,
    };
    const contact = sweepCharge(
      { x: 780, y: beetleY },
      { x: 780 + (400 / 60) * (end - start), y: beetleY },
      monster,
      slidingPlayer,
      {
        obstacles: [{ x: 688, y: 400, width: 224, height: 320 }],
        world: { width: 1600, height: 1200 },
      },
      { start, end },
    );
    expect(contact.contact).toBe(hit ? "player" : undefined);
    expect(contact.position.x).toBeCloseTo(stop);
    if (contact.contact === "player") expect(contact.playerAtContact.y).toBe(733);
  },
);
