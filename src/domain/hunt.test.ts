import { expect, test } from "vitest";
import { createCharacter, gainHuntReward, withCharacterStats } from "./character";
import { advanceHunt, createHunt, damageFor, monsterPursuit } from "./hunt";
import { grassRat, meadow } from "./meadow";

const regularRoll = { next: () => 0.5 };
const noDrop = { roll: () => 0.9 };

test("普攻可命中剛好 48px 的草鼠", () => {
  const character = createCharacter();
  const result = advanceHunt(
    createHunt(character, meadow),
    0,
    {
      character,
      positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 48, y: 0 } } },
      intent: { basicAttack: true },
    },
    regularRoll,
  );

  expect(result.events).toContainEqual({ type: "hit", target: 0, damage: 17 });
  expect(result.state.monsters[0]?.health).toBe(0);
});

test("超出 48px 時沿最後的移動方向揮砍", () => {
  const character = createCharacter();
  const positions = { player: { x: 0, y: 0 }, monsters: { 0: { x: 48.01, y: 0 } } };
  const moving = advanceHunt(
    createHunt(character, meadow),
    0,
    {
      character,
      positions,
      intent: { movement: { x: 0, y: -1 } },
    },
    regularRoll,
  );
  const result = advanceHunt(
    moving.state,
    0,
    {
      character,
      positions,
      intent: { basicAttack: true, movement: { x: 0, y: 0 } },
    },
    regularRoll,
  );

  expect(result.events).toEqual([{ type: "swing", facing: { x: 0, y: -1 } }]);
});

test("普攻自動轉向最近的活怪", () => {
  const character = createCharacter();
  const result = advanceHunt(
    createHunt(character, meadow),
    0,
    {
      character,
      positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 48, y: 0 }, 1: { x: 0, y: 42 } } },
      intent: { basicAttack: true, movement: { x: -1, y: 0 } },
    },
    regularRoll,
  );

  expect(result.events).toEqual([
    { type: "swing", facing: { x: 0, y: 42 } },
    { type: "hit", target: 1, damage: 17 },
    expect.objectContaining({ type: "kill", target: 1 }),
  ]);
});

test("按住普攻每隔 1294ms 命中，草鼠死亡只結算一次", () => {
  const character = createCharacter();
  const frame = {
    character,
    positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 44, y: 0 } } },
    intent: { basicAttack: true },
  };
  // Give the first target enough health to survive one deterministic hit.
  const hunt = createHunt(character, meadow);
  const initial = {
    ...hunt,
    monsters: hunt.monsters.map((monster) =>
      monster.id === 0 ? { ...monster, health: 34 } : monster,
    ),
  };
  const first = advanceHunt(initial, 0, frame, regularRoll, noDrop);
  const beforeReady = advanceHunt(first.state, 1293, frame, regularRoll, noDrop);
  expect(first.state.monsters[0]?.health).toBe(17);
  expect(beforeReady.events).toEqual([]);

  const second = advanceHunt(beforeReady.state, 1, frame, regularRoll, noDrop);
  expect(second.events).toContainEqual({ type: "hit", target: 0, damage: 17 });
  expect(second.state.monsters[0]?.health).toBe(0);
  expect(second.events).toContainEqual({
    type: "kill",
    target: 0,
    kind: "grass-rat",
    position: { x: 44, y: 0 },
    reward: { baseExperience: 5, jobExperience: 5 },
    drops: [],
  });

  expect(advanceHunt(second.state, 1294, frame, regularRoll, noDrop).events).toEqual([
    { type: "swing", facing: { x: 1, y: 0 } },
  ]);
});

test.each([1, 12])("Base %i 擊倒草鼠，獲得相同的 Base／Job 經驗", (baseLevel) => {
  const character = withCharacterStats({ ...createCharacter(), baseLevel });
  const hunt = createHunt(character, meadow);
  const frame = {
    character,
    positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 44, y: 0 } } },
    intent: { basicAttack: true },
  };
  const weakened = {
    ...hunt,
    monsters: hunt.monsters.map((monster) =>
      monster.id === 0 ? { ...monster, health: 1 } : monster,
    ),
  };
  const { events } = advanceHunt(weakened, 0, frame, regularRoll, noDrop);
  const kill = events.find((event) => event.type === "kill");
  if (!kill) throw new Error("沒有擊殺獎勵");
  expect(kill.reward).toEqual(grassRat.reward);
  expect(gainHuntReward(character, kill.reward)).toMatchObject({
    baseLevel,
    baseExperience: 5,
    jobExperience: 5,
  });
});

test("傷害先取攻擊倍率的整數，再扣防禦，最低 1", () => {
  expect(damageFor(5, 1.5, 2)).toBe(5);
  expect(damageFor(5, 1, 8)).toBe(1);
});

test("八隻草鼠分布在四個補生區，激怒後不論距離都追擊，離開入口安全區前不追", () => {
  const monsters = createHunt(createCharacter(), meadow).monsters.filter(
    ({ kind }) => kind.id === "grass-rat",
  );
  expect(monsters).toHaveLength(8);
  expect(new Set(monsters.map(({ spawnZoneId }) => spawnZoneId)).size).toBe(4);

  const rat = monsters[0];
  if (!rat) {
    throw new Error("風車草原缺少草鼠");
  }
  const angry = { ...rat, provoked: true };
  expect(monsterPursuit(angry, { x: 420, y: 600 }, { x: 200, y: 600 }, meadow)).toEqual({
    x: 0,
    y: 0,
  });
  expect(monsterPursuit(angry, { x: 1000, y: 600 }, { x: 360, y: 600 }, meadow)).toEqual({
    x: -128,
    y: 0,
  });
});

test("普攻 Miss 不扣草鼠血量，也不會激怒牠", () => {
  const character = createCharacter();
  const { events, state } = advanceHunt(
    createHunt(character, meadow),
    0,
    {
      character,
      positions: { player: { x: 0, y: 0 }, monsters: { 0: { x: 48, y: 0 } } },
      intent: { basicAttack: true },
    },
    { next: () => 0.99 },
  );

  expect(events).toContainEqual({ type: "miss", target: 0 });
  expect(state.monsters[0]).toMatchObject({ health: grassRat.health });
  expect(state.monsters[0]?.provoked).toBeUndefined();
});
