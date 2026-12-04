import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt } from "./hunt";
import { meadow } from "./meadow";

const noDrop = { next: () => 0.5 };

function encounter(playerX: number) {
  return {
    character: createCharacter(),
    positions: { player: { x: playerX, y: 400 }, monsters: { 0: { x: 400, y: 400 } } },
    intent: {},
  };
}

test.each([
  // grassRat.attack=5, character.defense=1 → damage=4; maxHealth=50 → 50-4=46
  { destination: 360, expectedHealth: 47, expectedEvents: [{ type: "player-hurt", damage: 3 }] },
  { destination: 359.99, expectedHealth: 50, expectedEvents: [] },
])(
  "草鼠在前搖結束時重新檢查距離（角色 x=$destination）",
  ({ destination, expectedHealth, expectedEvents }) => {
    const inRange = encounter(368);
    // 普攻命中草鼠才會激怒，之後的幀不再出手。
    const provoke = { ...inRange, intent: { basicAttack: true } };
    const warning = advanceHunt(createHunt(inRange.character, meadow), 0, provoke, noDrop);
    expect(warning.state.monsters[0]?.melee).toMatchObject({
      facing: { x: -32, y: 0 },
      remainingMs: 500,
    });
    const beforeStrike = advanceHunt(warning.state, 499, inRange, noDrop);
    expect(beforeStrike.state.health).toBe(50);
    expect(beforeStrike.events).toEqual([]);
    const strike = advanceHunt(beforeStrike.state, 1, encounter(destination), noDrop);
    expect(strike.state.health).toBe(expectedHealth);
    expect(strike.events).toEqual(expectedEvents);
  },
);

test("草鼠每隔 1500ms 出手，致死後只發出一次死亡事件", () => {
  // damage=4; start health=5 → first hit: 5-4=1, second hit: 1-4=-3→0 (fatal)
  const close = encounter(368);
  const provoke = { ...close, intent: { basicAttack: true } };
  const warning = advanceHunt(
    { ...createHunt(close.character, meadow), health: 5 },
    0,
    provoke,
    noDrop,
  );
  const first = advanceHunt(warning.state, 500, close, noDrop);
  expect(first.state.health).toBe(2);
  const nextWarning = advanceHunt(first.state, 1000, close, noDrop);
  const beforeStrike = advanceHunt(nextWarning.state, 499, close, noDrop);
  expect(beforeStrike.events).toEqual([]);
  const fatal = advanceHunt(beforeStrike.state, 1, close, noDrop);
  expect(fatal.state.health).toBe(0);
  expect(fatal.events).toEqual([{ type: "player-hurt", damage: 3 }, { type: "player-death" }]);
  expect(advanceHunt(fatal.state, 1500, close, noDrop).events).toEqual([]);
});

test("紅藥回復 40 生命，兩次使用間隔 100 ms，滿血時不消耗", () => {
  // maxHealth=50; healing=40; health: 5 → min(50,45)=45; health: 45 → min(50,85)=50
  const frame = { ...encounter(600), intent: { potion: true } };
  const initial = createHunt(frame.character, meadow);
  const full = advanceHunt(initial, 0, frame, noDrop);
  expect(full.state.potions).toBe(3);
  expect(full.state.potionIntervalRemainingMs).toBe(0);
  expect(full.events).toEqual([]);

  const first = advanceHunt({ ...full.state, health: 5 }, 0, frame, noDrop);
  expect(first.state).toMatchObject({ health: 45, potions: 2, potionIntervalRemainingMs: 100 });
  expect(first.events).toEqual([{ type: "potion-used" }]);

  const cooling = advanceHunt(first.state, 99, frame, noDrop);
  expect(cooling.state).toMatchObject({ health: 45, potions: 2, potionIntervalRemainingMs: 1 });
  expect(cooling.events).toEqual([]);

  const second = advanceHunt(cooling.state, 1, frame, noDrop);
  expect(second.state).toMatchObject({ health: 50, potions: 1, potionIntervalRemainingMs: 100 });
  expect(second.events).toEqual([{ type: "potion-used" }]);
});
