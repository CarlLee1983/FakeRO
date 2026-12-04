import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt, monsterPursuit } from "./hunt";
import { meadow, type Point, thornBee } from "./meadow";

const character = createCharacter();
const rng = { next: () => 0.5 };

test("兩隻刺蜂在草原停頓滿 600ms 後，才沿前搖鎖定的方向短衝", () => {
  const initial = createHunt(character, meadow);
  const bees = initial.monsters.filter(({ kind }) => kind.id === thornBee.id);
  expect(bees).toHaveLength(2);
  const [bee] = bees;
  if (!bee) {
    throw new Error("風車草原缺少刺蜂");
  }

  const position = { x: 1300, y: 400 };
  const close = { x: 1343, y: 400 };
  const sidestep = { x: 1368, y: 445 };
  const frame = (player: Point) => ({
    character,
    positions: { player, monsters: { [bee.id]: position } },
    intent: {},
  });

  const warning = advanceHunt(
    initial,
    100,
    { ...frame(close), intent: { basicAttack: true } },
    { next: () => 0.02 },
  );
  const early = advanceHunt(warning.state, 599, frame(sidestep), rng);
  const waitingBee = early.state.monsters[bee.id];
  if (!waitingBee) {
    throw new Error("前搖中的刺蜂消失");
  }
  expect(monsterPursuit(waitingBee, position, sidestep, meadow)).toEqual({ x: 0, y: 0 });
  expect(early.events).toEqual([]);

  const dash = advanceHunt(early.state, 1, frame(sidestep), rng);
  const dashingBee = dash.state.monsters[bee.id];
  if (!dashingBee) {
    throw new Error("短衝中的刺蜂消失");
  }
  const velocity = monsterPursuit(dashingBee, position, sidestep, meadow);
  expect(velocity.x).toBeGreaterThan(220);
  expect(velocity.y).toBe(0);
  expect(dash.events).toEqual([]);
});

test.each([
  { release: { x: 1368, y: 400 }, afterward: { x: 1350, y: 430 }, health: 43 },
  { release: { x: 1350, y: 430 }, afterward: { x: 1368, y: 400 }, health: 50 },
])("刺蜂短衝以前搖結束時的位置 $release 判定一次", ({ release, afterward, health }) => {
  const initial = createHunt(character, meadow);
  const bee = initial.monsters.find(({ kind }) => kind.id === thornBee.id);
  if (!bee) throw new Error("風車草原缺少刺蜂");
  const frame = (player: Point, beeX = 1300) => ({
    character,
    positions: { player, monsters: { [bee.id]: { x: beeX, y: 400 } } },
    intent: {},
  });
  const warning = advanceHunt(
    initial,
    100,
    { ...frame({ x: 1343, y: 400 }), intent: { basicAttack: true } },
    { next: () => 0.02 },
  );
  const before = advanceHunt(warning.state, 599, frame(release), rng);
  expect(before.events).toEqual([]);
  const dash = advanceHunt(before.state, 1, frame(release), rng);
  expect(dash.state.health).toBe(health);
  expect(dash.events).toEqual(health === 43 ? [{ type: "player-hurt", damage: 7 }] : []);
  const end = advanceHunt(dash.state, 180, frame(afterward, 1372), rng);
  expect(end.events).toEqual([]);
  expect(end.state.health).toBe(health);
});

test.each([
  { rolls: [0.6499, 0.0199], drops: ["bee-stinger", "short-blade"] },
  { rolls: [0.6499, 0.02], drops: ["bee-stinger"] },
  { rolls: [0.65, 0.0199], drops: ["short-blade"] },
  { rolls: [0.65, 0.02], drops: [] },
])(
  "刺蜂承受四次普攻後結算 Base 和 Job 經驗，蜂針 65%、短刀 2% 各自掉落（亂數 $rolls）",
  ({ rolls, drops }) => {
    const initial = createHunt(character, meadow);
    const bee = initial.monsters.find(({ kind }) => kind.id === thornBee.id);
    if (!bee) {
      throw new Error("風車草原缺少刺蜂");
    }
    const landed = { x: 1300, y: 400 };
    const strike = {
      character,
      positions: { player: { x: 1268, y: 400 }, monsters: { [bee.id]: landed } },
      intent: { basicAttack: true },
    };
    const sequence = rolls.values();
    const loot = { roll: () => sequence.next().value ?? 1 };
    // The deterministic attacks deal 7 damage each: 24 → 17 → 10 → 3 → 0.
    const first = advanceHunt(initial, 0, strike, rng, loot);
    expect(first.state.monsters[bee.id]?.health).toBe(17);
    expect(first.events).toContainEqual({ type: "hit", target: bee.id, damage: 7 });
    const second = advanceHunt(first.state, 1294, strike, rng, loot);
    expect(second.state.monsters[bee.id]?.health).toBe(10);
    const third = advanceHunt(second.state, 1294, strike, rng, loot);
    expect(third.state.monsters[bee.id]?.health).toBe(3);
    const fourth = advanceHunt(third.state, 1294, strike, rng, loot);
    expect(fourth.events).toContainEqual({
      type: "kill",
      target: bee.id,
      kind: "thorn-bee",
      position: landed,
      reward: { baseExperience: 8, jobExperience: 8 },
      drops: drops.map((id) => expect.objectContaining({ id })),
    });
    expect(fourth.state.groundDrops.map(({ item }) => item.id)).toEqual(drops);
    const next = advanceHunt(fourth.state, 1294, strike, rng, loot);
    expect(next.events.filter(({ type }) => type === "pickup")).toEqual(
      drops.map((id) => ({
        type: "pickup",
        drop: { item: expect.objectContaining({ id }), position: landed },
      })),
    );
    expect(next.events.filter(({ type }) => type === "kill")).toEqual([]);
  },
);

test("草原的岩山截斷刺蜂短衝，前搖結束時另一側的角色不扣血", () => {
  const initial = createHunt(character, meadow);
  const bee = initial.monsters.find(({ kind }) => kind === thornBee);
  if (!bee) throw new Error("風車草原缺少刺蜂");
  const position = { x: 1320, y: 776 };
  const player = { x: 1374, y: 821 };
  const gap = Math.hypot(54, 45);
  const state = {
    ...initial,
    monsters: initial.monsters.map((monster) =>
      monster !== bee
        ? monster
        : {
            ...monster,
            provoked: true,
            dash: {
              phase: "windup",
              remainingMs: 1,
              facing: { x: 54 / gap, y: 45 / gap },
            } as const,
          },
    ),
  };
  const cast = advanceHunt(
    state,
    1,
    {
      character,
      positions: { player, monsters: { [bee.id]: position } },
      physics: {
        player: { from: player, to: player, halfWidth: 13, halfHeight: 13 },
        monsters: { [bee.id]: { halfWidth: 11, halfHeight: 9 } },
      },
      intent: {},
    },
    rng,
  );
  expect(cast.state.health).toBe(character.maxHealth);
  expect(cast.state.monsters[bee.id]?.dash?.phase).toBe("dashing");
});
