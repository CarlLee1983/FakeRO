import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt } from "./hunt";
import { meadow } from "./meadow";

const noDrop = { next: () => 0.5 };

function provokedHunt(character: ReturnType<typeof createCharacter>) {
  const hunt = createHunt(character, meadow);
  return {
    ...hunt,
    monsters: hunt.monsters.map((monster) =>
      monster.id === 0 ? { ...monster, provoked: true } : monster,
    ),
  };
}

function encounter(playerX: number) {
  return {
    character: createCharacter(),
    positions: { player: { x: playerX, y: 400 }, monsters: { 0: { x: 400, y: 400 } } },
    intent: {},
  };
}

test("激怒的草鼠進入 40 px 時立即普攻，沒有前搖", () => {
  const outside = encounter(359.99);
  const provoked = advanceHunt(provokedHunt(outside.character), 0, outside, noDrop);
  expect(provoked.state.health).toBe(50);

  const strike = advanceHunt(provoked.state, 0, encounter(360), noDrop);
  expect(strike.state.health).toBe(48);
  expect(strike.events).toContainEqual({ type: "player-hurt", damage: 2 });
});

test("草鼠每隔 1500ms 出手，致死後只發出一次死亡事件", () => {
  const close = encounter(368);
  const first = advanceHunt({ ...provokedHunt(close.character), health: 4 }, 0, close, noDrop);
  expect(first.state.health).toBe(2);
  const beforeStrike = advanceHunt(first.state, 1499, close, noDrop);
  expect(beforeStrike.events).toEqual([]);
  const fatal = advanceHunt(beforeStrike.state, 1, close, noDrop);
  expect(fatal.state.health).toBe(0);
  expect(fatal.events.slice(-2)).toEqual([
    { type: "player-hurt", damage: 2 },
    { type: "player-death", attacker: { id: 0, facing: { x: -32, y: 0 } } },
  ]);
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
