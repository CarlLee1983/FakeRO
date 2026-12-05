import { expect, test } from "vitest";
import { createCharacter, gainHuntReward, withCharacterStats } from "./character";
import {
  advanceHunt,
  createHunt,
  type HuntFrame,
  type HuntPositions,
  type HuntState,
  monsterPursuit,
} from "./hunt";
import type { Rectangle } from "./hunting-ground";
import { huntingGroundPreviews, huntingGrounds } from "./hunting-grounds";
import type { Point } from "./meadow";
import { abandonedMine } from "./mine";

test("出發預覽列出廢棄礦坑，從南側入口入場並配置四區礦甲蟲", () => {
  const mine = huntingGrounds.find(({ name }) => name === "廢棄礦坑");
  if (!mine) throw new Error("城鎮沒有廢棄礦坑");
  expect(huntingGroundPreviews).toContainEqual(
    expect.objectContaining({
      name: "廢棄礦坑",
      recommendedLevel: 3,
      monsters: expect.arrayContaining(["礦甲蟲"]),
    }),
  );
  expect(mine.world).toEqual({ width: 1600, height: 1200 });
  expect(mine.arrival).toEqual({ x: 800, y: 1080 });
  expect(mine.entrance).toEqual({ x: 680, y: 1000, width: 240, height: 160 });
  expect(mine.obstacles).toEqual([
    { x: 688, y: 400, width: 224, height: 320 },
    { x: 424, y: 474, width: 112, height: 112 },
    { x: 1064, y: 474, width: 112, height: 112 },
  ]);
  const beetleZones = mine.spawnZones.filter(({ kind }) => kind.name === "礦甲蟲");
  expect(beetleZones).toHaveLength(4);
  expect(beetleZones).toEqual(
    [
      [720, 790],
      [440, 640],
      [1000, 640],
      [720, 160],
    ].map(([x, y]) => expect.objectContaining({ x, y, width: 160, height: 120, count: 2 })),
  );
  expect(
    createHunt(createCharacter(), mine).monsters.filter(({ kind }) => kind.name === "礦甲蟲"),
  ).toHaveLength(8);
});

test("礦甲蟲只在激怒後追近，距離在 64–128 px 時鎖定方向，側移後仍朝原方向直衝", () => {
  const character = createCharacter();
  const rng = { next: () => 0.5 };
  const hunt = createHunt(character, abandonedMine);
  const start = { x: 760, y: 830 };
  const face = { x: 801, y: 830 };
  const side = { x: 800, y: 888 };
  function step(
    previous: HuntState,
    elapsed: number,
    player: Point,
    basicAttack = false,
    roll = rng,
  ) {
    return advanceHunt(
      previous,
      elapsed,
      { character, positions: { player, monsters: { 0: start } }, intent: { basicAttack } },
      roll,
    );
  }
  const quiet = step(hunt, 0, face);
  expect(quiet.state.monsters[0]?.dash).toBeUndefined();
  const provoked = step(quiet.state, 0, face, true);
  const beetle = provoked.state.monsters[0];
  if (!beetle) throw new Error("沒有入口礦甲蟲");
  expect(
    monsterPursuit({ ...beetle, dash: undefined }, start, { x: 889, y: 830 }, abandonedMine),
  ).toEqual({ x: 80, y: 0 });

  const cast = step(provoked.state, 100, { x: 830, y: 830 }, false, { next: () => 0.02 });
  const windingUp = step(cast.state, 799, side);
  expect(windingUp.state.monsters[0]?.dash).toMatchObject({
    phase: "windup",
    facing: { x: 1, y: 0 },
  });
  expect(windingUp.monsterMoves.size).toBe(0);
  const dashing = step(windingUp.state, 101, side);
  expect(dashing.monsterMoves.get(0)).toEqual({ x: 800, y: 830 });
  expect(dashing.state.health).toBe(50);
});

function chargeFixture(obstacles: readonly Rectangle[] = abandonedMine.obstacles) {
  const fresh = createCharacter();
  const character = { ...fresh, jobLevel: 4, skills: { ...fresh.skills, basic: 3 } };
  const rng = { next: () => 0.5 };
  const start = { x: 760, y: 830 };
  const facingPlayer = { x: 801, y: 830 };
  const initial = createHunt(character, { ...abandonedMine, obstacles });
  function step(
    previous: HuntState,
    elapsed: number,
    positions: HuntPositions,
    options: { intent?: HuntFrame["intent"]; playerStart?: Point; roll?: typeof rng } = {},
  ) {
    const { intent = {}, playerStart = positions.player, roll = rng } = options;
    return advanceHunt(
      previous,
      elapsed,
      {
        character,
        positions,
        intent,
        physics: {
          player: { from: playerStart, to: positions.player, halfWidth: 13, halfHeight: 13 },
          monsters: { 0: { halfWidth: 11, halfHeight: 9 } },
        },
      },
      roll,
    );
  }
  const struck = step(
    initial,
    0,
    { player: facingPlayer, monsters: { 0: start } },
    { intent: { basicAttack: true } },
  );
  const provoked = step(
    struck.state,
    100,
    { player: { x: 830, y: 830 }, monsters: { 0: start } },
    { roll: { next: () => 0.02 } },
  );
  const charging = step(provoked.state, 800, {
    player: { x: 801, y: 859 },
    monsters: { 0: start },
  });
  return { start, provoked, charging, step };
}

test.each([
  { contact: "player", stop: { x: 836, y: 830 }, health: 40 },
  { contact: "blocker", stop: { x: 809, y: 830 }, health: 50 },
] as const)(
  "衝鋒先碰 $contact 時在接觸點收招，且不會在重疊時重複傷害",
  ({ contact, stop, health }) => {
    const obstacles = contact === "blocker" ? [{ x: 820, y: 800, width: 20, height: 40 }] : [];
    const { start, provoked, step } = chargeFixture(obstacles);
    const player = { x: 860, y: 830 };
    const release = step(provoked.state, 800, { player, monsters: { 0: start } });
    expect(release.state.health).toBe(health);
    expect(release.events).toEqual(
      contact === "player" ? [{ type: "player-hurt", damage: 10 }] : [],
    );

    const settle = step(release.state, 250, { player, monsters: { 0: start } });
    expect(settle.monsterMoves.get(0)).toEqual(stop);
    expect(settle.state.health).toBe(health);
    expect(settle.events).toEqual([]);
    const lingering = step(settle.state, 1199, { player, monsters: { 0: stop } });
    if (contact === "player") {
      expect(lingering.events.map(({ type }) => type)).toEqual(["monster-swing", "player-hurt"]);
      expect(lingering.state.health).toBe(health - 10);
    } else {
      expect(lingering.events).toEqual([]);
    }
    expect(lingering.state.monsters[0]?.dash).toBeUndefined();
  },
);

test.each([920, 921])(
  "最後一個粗步在 160 px 截止，只接受截止點 x=920 內的接觸 x=%i",
  (contactX) => {
    const { start, provoked, step } = chargeFixture();
    const player = { x: contactX + 24, y: 830 };
    const charging = step(provoked.state, 800, { player, monsters: { 0: start } });
    expect(charging.state.health).toBe(contactX === 920 ? 40 : 50);
    const first = step(charging.state, 125, { player, monsters: { 0: start } });
    expect(first.monsterMoves.get(0)).toEqual({ x: 810, y: 830 });
    const second = step(first.state, 900, { player, monsters: { 0: { x: 810, y: 830 } } });
    expect(second.monsterMoves.get(0)).toEqual({ x: 920, y: 830 });
    expect(second.state.health).toBe(contactX === 920 ? 40 : 50);
    expect(second.state.monsters[0]?.dash).toBeUndefined();
  },
);

test.each([
  { fromY: 849, toY: 857, stopX: 763.2, health: 50 },
  { fromY: 857, toY: 849, stopX: 760.8, health: 50 },
  { fromY: 847, toY: 855, stopX: 760, health: 40 },
])(
  "前搖在步中結束時，以該時點的位置判定並繼續掃掠角色移動（$fromY 到 $toY）",
  ({ fromY, toY, stopX, health }) => {
    const { start, provoked, step } = chargeFixture();
    const nearWindupEnd = step(provoked.state, 792, {
      player: { x: 770, y: fromY },
      monsters: { 0: start },
    });
    const result = step(
      nearWindupEnd.state,
      16,
      { player: { x: 770, y: toY }, monsters: { 0: start } },
      { playerStart: { x: 770, y: fromY } },
    );
    expect(result.monsterMoves.get(0)?.x).toBeCloseTo(stopX);
    expect(result.state.health).toBe(health);
  },
);

test.each([
  { fromY: 854, toY: 850, stopX: 920 },
  { fromY: 856, toY: 836, stopX: 919.6 },
])(
  "最後一步只掃掠仍在移動的前 5 ms（$fromY 到 $toY），後續接觸不造成傷害",
  ({ fromY, toY, stopX }) => {
    const { start, charging, step } = chargeFixture();
    const first = step(charging.state, 395, {
      player: { x: 940, y: fromY },
      monsters: { 0: start },
    });
    expect(first.monsterMoves.get(0)).toEqual({ x: 918, y: 830 });
    const last = step(
      first.state,
      20,
      { player: { x: 940, y: toY }, monsters: { 0: { x: 918, y: 830 } } },
      { playerStart: { x: 940, y: fromY } },
    );
    expect(last.monsterMoves.get(0)?.x).toBeCloseTo(stopX);
    expect(last.state.health).toBe(50);
  },
);

test("越過追擊上限的衝鋒接觸不造成傷害，返回補生區後回到被動", () => {
  const { charging, step } = chargeFixture();
  const player = { x: 1340, y: 850 };
  const crossing = step(charging.state, 200, {
    player,
    monsters: { 0: { x: 1260, y: 850 } },
  });
  expect(crossing.events).toEqual([]);
  const retreating = crossing.state.monsters[0];
  expect(retreating).toMatchObject({ health: 51, returnTarget: { x: 800, y: 850 } });
  expect(retreating?.dash).toBeUndefined();
  expect(crossing.state.health).toBe(50);
  if (!retreating) throw new Error("礦甲蟲未返回補生區");
  expect(monsterPursuit(retreating, { x: 1316, y: 850 }, player, abandonedMine)).toEqual({
    x: -80,
    y: 0,
  });
  const returned = step(crossing.state, 16, {
    player: { x: 810, y: 850 },
    monsters: { 0: { x: 800, y: 850 } },
  });
  expect(returned.state.monsters[0]).toMatchObject({ health: 51 });
  expect(returned.state.monsters[0]?.returnTarget).toBeUndefined();
  expect(returned.state.monsters[0]?.provoked).toBeUndefined();
  expect(returned.state.monsters[0]?.dash).toBeUndefined();
});

test("入口保護可擋下已起手的衝鋒，礦坑內也可坐下回血", () => {
  const { start, provoked, step } = chargeFixture();
  const player = { x: 800, y: 1020 };
  const safe = step(
    provoked.state,
    800,
    { player, monsters: { 0: { x: 760, y: 1020 } } },
    { intent: { toggleSitting: true } },
  );
  expect(safe.events).toEqual([]);
  expect(safe.state.sitting).toBe(true);
  const injured = step(provoked.state, 800, { player: { x: 860, y: 830 }, monsters: { 0: start } });
  const seated = step(
    injured.state,
    0,
    { player, monsters: {} },
    { intent: { toggleSitting: true } },
  );
  const rest = step(seated.state, 3000, { player, monsters: {} });
  expect(rest.state.health).toBe(41);
});

test("STR 16、Base 3 穿舊刀普攻四刀才擊倒滿血礦甲蟲", () => {
  const leveled = gainHuntReward(createCharacter(), {
    baseExperience: 90,
    jobExperience: 0,
  });
  const character = withCharacterStats({
    ...leveled,
    stats: { str: 16, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  });
  expect(character.baseLevel).toBe(3);
  const rng = { next: () => 0.5 };
  const frame = {
    character,
    positions: { player: { x: 800, y: 830 }, monsters: { 0: { x: 760, y: 830 } } },
    intent: { basicAttack: true },
  };
  let hunt = createHunt(character, abandonedMine);
  for (const health of [38, 24, 10, 0]) {
    const step = advanceHunt(hunt, 1294, frame, rng);
    expect(step.state.monsters[0]?.health).toBe(health);
    expect(step.events.some(({ type }) => type === "kill")).toBe(health === 0);
    hunt = step.state;
  }
});
