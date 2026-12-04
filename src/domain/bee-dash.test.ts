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
  const close = { x: 1340, y: 400 };
  const sidestep = { x: 1368, y: 445 };
  const frame = (player: Point) => ({
    character,
    positions: { player, monsters: { [bee.id]: position } },
    intent: {},
  });

  const warning = advanceHunt(initial, 0, { ...frame(close), intent: { basicAttack: true } }, rng);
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
  // thornBee.attackRange.max=8, character.defense=1 → damage=7; maxHealth=50 → 50-7=43
  { player: { x: 1368, y: 400 }, health: 43, damage: [{ type: "player-hurt", damage: 7 }] },
  { player: { x: 1350, y: 430 }, health: 50, damage: [] },
])("刺蜂只在短衝結束時判定命中（角色位於 $player）", ({ player, health, damage }) => {
  const initial = createHunt(character, meadow);
  const bee = initial.monsters.find(({ kind }) => kind.id === thornBee.id);
  if (!bee) {
    throw new Error("風車草原缺少刺蜂");
  }
  const encounter = {
    character,
    positions: { player: { x: 1368, y: 400 }, monsters: { [bee.id]: { x: 1300, y: 400 } } },
    intent: {},
  };
  const warning = advanceHunt(
    initial,
    0,
    {
      ...encounter,
      positions: { ...encounter.positions, player: { x: 1340, y: 400 } },
      intent: { basicAttack: true },
    },
    rng,
  );
  const dash = advanceHunt(warning.state, 600, encounter, rng);
  const beforeImpact = advanceHunt(dash.state, 179, encounter, rng);
  expect(beforeImpact.events).toEqual([]);

  const end = {
    ...encounter,
    positions: { player, monsters: { [bee.id]: { x: 1372, y: 400 } } },
  };
  const impact = advanceHunt(beforeImpact.state, 1, end, rng);
  expect(impact.state.health).toBe(health);
  expect(impact.events).toEqual(damage);
  expect(advanceHunt(impact.state, 16, end, rng).events).toEqual([]);
});

test.each([
  { rolls: [0.6499, 0.0199], drops: ["bee-stinger", "short-blade"] },
  { rolls: [0.6499, 0.02], drops: ["bee-stinger"] },
  { rolls: [0.65, 0.0199], drops: ["short-blade"] },
  { rolls: [0.65, 0.02], drops: [] },
])(
  "刺蜂承受六次普攻後結算 Base 和 Job 經驗，蜂針 65%、短刀 2% 各自掉落（亂數 $rolls）",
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
    // thornBee.health=24, thornBee.hardDef=1, character.attack=5 → damage=4
    // 6 hits to kill: 24→20→16→12→8→4→0
    const first = advanceHunt(initial, 0, strike, rng, loot);
    expect(first.state.monsters[bee.id]?.health).toBe(20);
    expect(first.events).toContainEqual({ type: "hit", target: bee.id, damage: 4 });
    const second = advanceHunt(first.state, 550, strike, rng, loot);
    expect(second.state.monsters[bee.id]?.health).toBe(16);
    const third = advanceHunt(second.state, 550, strike, rng, loot);
    expect(third.state.monsters[bee.id]?.health).toBe(12);
    const fourth = advanceHunt(third.state, 550, strike, rng, loot);
    expect(fourth.state.monsters[bee.id]?.health).toBe(8);
    const fifth = advanceHunt(fourth.state, 550, strike, rng, loot);
    expect(fifth.state.monsters[bee.id]?.health).toBe(4);
    const sixth = advanceHunt(fifth.state, 550, strike, rng, loot);
    expect(sixth.events).toContainEqual({
      type: "kill",
      target: bee.id,
      kind: "thorn-bee",
      position: landed,
      reward: { baseExperience: 8, jobExperience: 8 },
      drops: drops.map((id) => expect.objectContaining({ id })),
    });
    expect(sixth.state.groundDrops.map(({ item }) => item.id)).toEqual(drops);
    const next = advanceHunt(sixth.state, 550, strike, rng, loot);
    expect(next.events.filter(({ type }) => type === "pickup")).toEqual(
      drops.map((id) => ({
        type: "pickup",
        drop: { item: expect.objectContaining({ id }), position: landed },
      })),
    );
    expect(next.events.filter(({ type }) => type === "kill")).toEqual([]);
  },
);
