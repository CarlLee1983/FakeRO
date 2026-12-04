import { expect, test } from "vitest";
import { createCharacter, withCharacterStats } from "./character";
import { advanceHunt, createHunt, type HuntState } from "./hunt";
import { abandonedMine } from "./mine";
import { seededRng } from "./rng";
import { sunkenTemple, templeGatekeeper, templePriest, tideGuard } from "./temple";

test("祭司進入攻擊範圍後每 100 ms 檢查一次，失敗的擲骰不觸發前搖", () => {
  const character = createCharacter();
  const initial = createHunt(character, sunkenTemple);
  const priest = initial.monsters.find(({ kind }) => kind.id === templePriest.id);
  if (!priest) throw new Error("神殿缺少祭司");
  const frame = {
    character,
    positions: { player: { x: 360, y: 890 }, monsters: { [priest.id]: { x: 360, y: 560 } } },
    intent: {},
  };
  const rng = seededRng(13);
  const entered = advanceHunt(initial, 99, frame, rng);
  expect(entered.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const firstThink = advanceHunt(entered.state, 1, frame, rng);
  expect(firstThink.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const secondThink = advanceHunt(firstThink.state, 100, frame, rng);
  expect(secondThink.state.monsters[priest.id]?.aimedAttack).toMatchObject({
    type: "beam",
    phase: "windup",
    remainingMs: 1000,
  });
});

test("250 ms 包含兩次思考，保留的 50 ms 會計入下一次", () => {
  const character = createCharacter();
  const initial = createHunt(character, sunkenTemple);
  const priest = initial.monsters.find(({ kind }) => kind.id === templePriest.id);
  if (!priest) throw new Error("神殿缺少祭司");
  const frame = {
    character,
    positions: { player: { x: 360, y: 890 }, monsters: { [priest.id]: { x: 360, y: 560 } } },
    intent: {},
  };

  const ready = advanceHunt(initial, 0, frame, { next: () => 0.5 });
  const rolls = [0.5, 0.5, 0.01].values();
  const rng = { next: () => rolls.next().value ?? 0.5 };
  const coarse = advanceHunt(ready.state, 250, frame, rng);
  expect(coarse.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const early = advanceHunt(coarse.state, 49, frame, rng);
  expect(early.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const thirdThink = advanceHunt(early.state, 1, frame, rng);
  expect(thirdThink.state.monsters[priest.id]?.aimedAttack).toMatchObject({ type: "beam" });
});

test("礦甲蟲只在追擊且超過兩格時發動直衝，離開範圍仍計入 5 秒冷卻", () => {
  const character = createCharacter();
  const initial = createHunt(character, abandonedMine);
  const step = (state: HuntState, elapsed: number, distance: number, basicAttack = false) =>
    advanceHunt(
      state,
      elapsed,
      {
        character,
        positions: { player: { x: 760 + distance, y: 830 }, monsters: { 0: { x: 760, y: 830 } } },
        intent: { basicAttack },
      },
      basicAttack ? { next: () => 0.25 } : seededRng(7),
    );
  const idle = step(initial, 100, 65);
  expect(idle.state.monsters[0]?.dash).toBeUndefined();
  const provoked = step(idle.state, 0, 45, true);
  const near = step(provoked.state, 100, 64);
  expect(near.state.monsters[0]?.dash).toBeUndefined();

  const cast = step(near.state, 100, 65);
  expect(cast.state.monsters[0]?.dash?.phase).toBe("windup");
  const charge = step(cast.state, 1200, 100);
  expect(charge.state.monsters[0]?.dash).toBeUndefined();

  const away = step(charge.state, 3000, 200);
  const early = step(away.state, 799, 65);
  expect(early.state.monsters[0]?.dash).toBeUndefined();
  const ready = step(early.state, 1, 65);
  expect(ready.state.monsters[0]?.dash?.phase).toBe("windup");
});

test.each([
  { health: 96, roll: 0.049, skill: "beam" },
  { health: 96, roll: 0.05, skill: "sweep" },
  { health: 96, roll: 0.129, skill: "sweep" },
  { health: 96, roll: 0.13, skill: undefined },
  { health: 95, roll: 0.199, skill: "sweep" },
  { health: 95, roll: 0.2, skill: undefined },
])("守門者 HP $health 時一次擲骰 $roll 決定直射或扇掃", ({ health, roll, skill }) => {
  const character = createCharacter();
  const initial = createHunt(character, sunkenTemple);
  const gatekeeper = initial.monsters.find(({ kind }) => kind.id === templeGatekeeper.id);
  if (!gatekeeper) throw new Error("神殿缺少守門者");
  const state = {
    ...initial,
    monsters: initial.monsters.map((monster) =>
      monster === gatekeeper ? { ...monster, health } : monster,
    ),
  };
  const frame = {
    character,
    positions: { player: { x: 860, y: 230 }, monsters: { [gatekeeper.id]: { x: 770, y: 230 } } },
    intent: {},
  };
  let rolls = 0;
  const result = advanceHunt(state, 100, frame, {
    next: () => {
      rolls += 1;
      return roll;
    },
  });
  expect(result.state.monsters[gatekeeper.id]?.aimedAttack?.type).toBe(skill);
  expect(rolls).toBe(1);
});

test.each([
  { priestY: 560, blocked: false, queued: false, expected: "player-hurt" },
  { priestY: 590, blocked: true, queued: false, expected: "miss" },
  { priestY: 590, blocked: true, queued: true, expected: "player-hurt" },
])(
  "圍攻依祭司的視線與既有前搖計數（$priestY、遮擋 $blocked、前搖 $queued）",
  ({ priestY, blocked, queued, expected }) => {
    const novice = createCharacter();
    const character = withCharacterStats({ ...novice, stats: { ...novice.stats, agi: 90 } });
    const initial = createHunt(character, {
      ...sunkenTemple,
      obstacles: blocked ? [{ x: 340, y: 720, width: 40, height: 40 }] : [],
    });
    const [striker, pursuer] = initial.monsters.filter(({ kind }) => kind === tideGuard);
    const priest = initial.monsters.find(({ kind }) => kind === templePriest);
    if (!striker || !pursuer || !priest) throw new Error("神殿缺少測試怪物");
    const state = {
      ...initial,
      monsters: queued
        ? initial.monsters.map((monster) =>
            monster === priest
              ? {
                  ...monster,
                  aimedAttack: {
                    type: "beam",
                    phase: "windup",
                    facing: { x: 0, y: 1 },
                    remainingMs: 500,
                  } as const,
                }
              : monster,
          )
        : initial.monsters,
    };
    const frame = {
      character,
      positions: {
        player: { x: 360, y: 890 },
        monsters: {
          [striker.id]: { x: 390, y: 890 },
          [pursuer.id]: { x: 420, y: 890 },
          [priest.id]: { x: 360, y: priestY },
        },
      },
      intent: {},
    };
    // The tide guard hits on a 28% roll only when three monsters reduce FLEE.
    expect(advanceHunt(state, 0, frame, { next: () => 0.28 }).events[1]?.type).toBe(expected);
  },
);
