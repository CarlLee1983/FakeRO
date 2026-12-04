import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt } from "./hunt";
import { meadow } from "./meadow";

const noDrop = { next: () => 0.5 };

test("迴旋斬同時命中半徑 80px 內的所有活怪", () => {
  const character = createCharacter();
  const result = advanceHunt(
    createHunt(character, meadow),
    0,
    {
      character,
      positions: {
        player: { x: 0, y: 0 },
        monsters: { 0: { x: 48, y: 64 }, 1: { x: -65, y: 0 }, 2: { x: 80.01, y: 0 } },
      },
      intent: { spinAttack: true },
    },
    noDrop,
  );

  // spin damage at job 1: floor(18*1.4)=25
  expect(result.events.filter(({ type }) => type === "hit")).toEqual([
    { type: "hit", target: 0, damage: 25 },
    { type: "hit", target: 1, damage: 25 },
  ]);
  expect(result.state.monsters.slice(0, 3).map(({ health }) => health)).toEqual([0, 0, 16]);
});

test("能量從 30 開始，迴旋斬扣 8 並冷卻 3 秒，能量每秒回 1", () => {
  const character = createCharacter();
  const frame = {
    character,
    positions: { player: { x: 0, y: 0 }, monsters: {} },
    intent: { spinAttack: true },
  };
  const initial = createHunt(character, meadow);
  expect(initial.energy).toBe(30);

  const first = advanceHunt(initial, 0, frame, noDrop);
  expect(first.events).toEqual([{ type: "spin", radius: 80 }]);
  expect(first.state.energy).toBe(22);
  expect(first.state.spinCooldownMs).toBe(3000);

  const cooling = advanceHunt(first.state, 2999, frame, noDrop);
  expect(cooling.events).toEqual([]);
  expect(cooling.state.energy).toBeCloseTo(24.999);
  expect(cooling.state.spinCooldownMs).toBe(1);

  const ready = advanceHunt(cooling.state, 1, frame, noDrop);
  expect(ready.events).toEqual([{ type: "spin", radius: 80 }]);
  expect(ready.state.energy).toBeCloseTo(17);
});

test("能量不足時無法施放，能量回復至 8 時可以再施放，能量不超過 30", () => {
  const character = createCharacter();
  const frame = {
    character,
    positions: { player: { x: 0, y: 0 }, monsters: {} },
    intent: { spinAttack: true },
  };
  let state = advanceHunt(createHunt(character, meadow), 0, frame, noDrop).state;
  for (let cast = 0; cast < 4; cast += 1) {
    state = advanceHunt(state, 3000, frame, noDrop).state;
  }
  expect(state.energy).toBe(2);

  const insufficient = advanceHunt(state, 3000, frame, noDrop);
  expect(insufficient.events).toEqual([]);
  expect(insufficient.state.energy).toBe(5);
  expect(insufficient.state.spinCooldownMs).toBe(0);

  const enough = advanceHunt(insufficient.state, 3000, frame, noDrop);
  expect(enough.events).toEqual([{ type: "spin", radius: 80 }]);
  expect(enough.state.energy).toBe(0);

  const full = advanceHunt(enough.state, 60_000, { ...frame, intent: {} }, noDrop);
  expect(full.state.energy).toBe(30);
});

test.each([
  [1, 25],
  [2, 30],
  [3, 30],
  [4, 36],
  [5, 36],
])("Job %i 的迴旋斬對草鼠造成 %i 傷害", (jobLevel, damage) => {
  const character = { ...createCharacter(), jobLevel };
  const result = advanceHunt(
    createHunt(character, meadow),
    0,
    {
      character,
      positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 50, y: 0 } } },
      intent: { spinAttack: true },
    },
    noDrop,
  );

  expect(result.events).toContainEqual({ type: "hit", target: 0, damage });
});

test("普攻與迴旋斬同幀命中同一隻怪只結算一次", () => {
  const character = createCharacter();
  const frame = {
    character,
    positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 30, y: 0 } } },
  };
  // The 8-damage basic attack leaves a 10-HP rat alive for the 25-damage spin.
  const initial = createHunt(character, meadow);
  const preWounded = {
    ...initial,
    monsters: initial.monsters.map((m) => (m.id === 0 ? { ...m, health: 10 } : m)),
  };
  const bothHit = advanceHunt(
    preWounded,
    0,
    {
      ...frame,
      intent: { basicAttack: true, spinAttack: true },
    },
    noDrop,
    { roll: () => 0 },
  );
  expect(bothHit.events.filter(({ type }) => type === "hit")).toHaveLength(2);
  expect(bothHit.events.filter(({ type }) => type === "kill")).toHaveLength(1);

  expect(bothHit.state.groundDrops).toMatchObject([
    { item: { id: "rat-tail" }, position: { x: 30, y: 0 } },
    { item: { id: "grass-rat-card" }, position: { x: 30, y: 0 } },
  ]);

  // A second basic attack kills the weakened rat before the spin.
  const wounded = advanceHunt(
    preWounded,
    0,
    {
      ...frame,
      intent: { basicAttack: true },
    },
    noDrop,
  );
  const lethalBasic = advanceHunt(
    wounded.state,
    550,
    {
      ...frame,
      intent: { basicAttack: true, spinAttack: true },
    },
    noDrop,
  );
  expect(lethalBasic.events.filter(({ type }) => type === "hit")).toHaveLength(1);
  expect(lethalBasic.events.filter(({ type }) => type === "kill")).toHaveLength(1);
});
