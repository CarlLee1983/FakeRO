import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt } from "./hunt";
import { meadow } from "./meadow";

const character = createCharacter();
const rng = { next: () => 0.5 };
const [firstZone, secondZone] = meadow.spawnZones;
const ground = {
  ...meadow,
  spawnZones: [
    { ...firstZone, count: 1, respawnDelayMs: 60_000, pursuitLeashDistance: 240 },
    { ...secondZone, count: 1 },
  ],
};

test("同一獵場的補生區各自使用覆寫的 60 秒與預設的 10 秒", () => {
  const initial = createHunt(character, ground);
  const fallen = {
    ...initial,
    monsters: initial.monsters.map((monster) => ({ ...monster, health: 0 })),
  };
  const frame = {
    character,
    positions: { player: ground.arrival, monsters: {} },
    intent: {},
  };
  const waiting = advanceHunt(fallen, 0, frame, rng);
  expect(waiting.state.monsters.map(({ respawnRemainingMs }) => respawnRemainingMs)).toEqual([
    60_000, 10_000,
  ]);

  const defaultReady = advanceHunt(waiting.state, 10_000, frame, rng);
  expect(defaultReady.events).toMatchObject([{ type: "respawn", target: 1 }]);
  const early = advanceHunt(defaultReady.state, 49_999, frame, rng);
  expect(early.events).toEqual([]);
  expect(early.state.monsters.map(({ health }) => health)).toEqual([0, 16]);
  expect(advanceHunt(early.state, 1, frame, rng).events).toMatchObject([
    { type: "respawn", target: 0 },
  ]);
});

test("同一獵場的怪物各自超出補生區的 240 px 或 480 px 才放棄追擊", () => {
  const initial = createHunt(character, ground);
  const pursuing = {
    ...initial,
    monsters: initial.monsters.map((monster) => ({ ...monster, provoked: true, health: 9 })),
  };
  const step = (y: number) =>
    advanceHunt(
      pursuing,
      0,
      {
        character,
        positions: {
          player: { x: 480, y: 600 },
          monsters: { 0: { x: 480, y }, 1: { x: 1330, y } },
        },
        intent: {},
      },
      rng,
    ).state.monsters;

  expect(step(490).map(({ returnTarget }) => returnTarget)).toEqual([undefined, undefined]);
  expect(
    step(491).map(({ returnTarget, provoked, health }) => ({ returnTarget, provoked, health })),
  ).toEqual([
    { returnTarget: { x: 480, y: 250 }, provoked: undefined, health: 9 },
    { returnTarget: undefined, provoked: true, health: 9 },
  ]);
  expect(step(730)[1]?.returnTarget).toBeUndefined();
  expect(step(731)[1]?.returnTarget).toEqual({ x: 1330, y: 250 });
});

test.each([
  { target: 0, delayMs: 60_000, playerX: 460, cornerX: 580 },
  { target: 1, delayMs: 10_000, playerX: 1310, cornerX: 1430 },
])(
  "補生區 $target 在最遠角恰距角色 200 px 時等待安全位置",
  ({ target, delayMs, playerX, cornerX }) => {
    const initial = createHunt(character, ground);
    const waiting = {
      ...initial,
      monsters: initial.monsters.map((monster) =>
        monster.id === target ? { ...monster, health: 0, respawnRemainingMs: delayMs } : monster,
      ),
    };
    const frame = {
      character,
      positions: { player: { x: playerX, y: 170 }, monsters: {} },
      intent: {},
    };
    const blocked = advanceHunt(waiting, delayMs, frame, rng);
    expect(blocked.events).toEqual([]);
    expect(blocked.state.monsters[target]).toMatchObject({ health: 0, respawnRemainingMs: 0 });

    const clear = advanceHunt(
      blocked.state,
      1,
      { ...frame, positions: { ...frame.positions, player: { x: playerX - 1, y: 170 } } },
      rng,
    );
    expect(clear.events).toEqual([{ type: "respawn", target, position: { x: cornerX, y: 330 } }]);
    expect(clear.state.monsters[target]?.health).toBe(16);
  },
);
