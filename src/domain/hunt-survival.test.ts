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
  { destination: 360, expectedHealth: 97, expectedEvents: [{ type: "player-hurt", damage: 3 }] },
  { destination: 359.99, expectedHealth: 100, expectedEvents: [] },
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
    expect(beforeStrike.state.health).toBe(100);
    expect(beforeStrike.events).toEqual([]);
    const strike = advanceHunt(beforeStrike.state, 1, encounter(destination), noDrop);
    expect(strike.state.health).toBe(expectedHealth);
    expect(strike.events).toEqual(expectedEvents);
  },
);

test("草鼠每隔 1500ms 出手，致死後只發出一次死亡事件", () => {
  const close = encounter(368);
  const provoke = { ...close, intent: { basicAttack: true } };
  const warning = advanceHunt(
    { ...createHunt(close.character, meadow), health: 4 },
    0,
    provoke,
    noDrop,
  );
  const first = advanceHunt(warning.state, 500, close, noDrop);
  expect(first.state.health).toBe(1);
  const nextWarning = advanceHunt(first.state, 1000, close, noDrop);
  const beforeStrike = advanceHunt(nextWarning.state, 499, close, noDrop);
  expect(beforeStrike.events).toEqual([]);
  const fatal = advanceHunt(beforeStrike.state, 1, close, noDrop);
  expect(fatal.state.health).toBe(0);
  expect(fatal.events).toEqual([{ type: "player-hurt", damage: 3 }, { type: "player-death" }]);
  expect(advanceHunt(fatal.state, 1500, close, noDrop).events).toEqual([]);
});

test("紅藥回復 40 生命，冷卻四秒，滿血時不消耗", () => {
  const frame = { ...encounter(600), intent: { potion: true } };
  const initial = createHunt(frame.character, meadow);
  const full = advanceHunt(initial, 0, frame, noDrop);
  expect(full.state.potions).toBe(3);
  expect(full.state.potionCooldownMs).toBe(0);
  expect(full.events).toEqual([]);

  const first = advanceHunt({ ...full.state, health: 45 }, 0, frame, noDrop);
  expect(first.state).toMatchObject({ health: 85, potions: 2, potionCooldownMs: 4000 });
  expect(first.events).toEqual([{ type: "potion-used" }]);

  const cooling = advanceHunt(first.state, 3999, frame, noDrop);
  expect(cooling.state).toMatchObject({ health: 85, potions: 2, potionCooldownMs: 1 });
  expect(cooling.events).toEqual([]);

  const second = advanceHunt(cooling.state, 1, frame, noDrop);
  expect(second.state).toMatchObject({ health: 100, potions: 1, potionCooldownMs: 4000 });
  expect(second.events).toEqual([{ type: "potion-used" }]);
});
