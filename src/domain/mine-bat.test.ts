import { expect, test } from "vitest";
import { createCharacter, gainHuntReward, withCharacterStats } from "./character";
import { advanceHunt, createHunt, type HuntState } from "./hunt";
import type { HuntGround } from "./hunting-ground";
import { huntingGroundPreviews } from "./hunting-grounds";
import type { Point } from "./meadow";
import { abandonedMine } from "./mine";

const rng = { next: () => 0.5 };
const character = createCharacter();

function encounter(ground: HuntGround = abandonedMine) {
  const initial = createHunt(character, ground);
  const bat = initial.monsters.find(({ kind }) => kind.name === "穴蝠");
  if (!bat) throw new Error("礦坑沒有穴蝠");
  const { id } = bat;
  const position = { x: 523, y: 596 };
  const clear = { x: 563, y: 596 };
  function step(state: HuntState, dt: number, player = clear, batPosition: Point = position) {
    return advanceHunt(
      state,
      dt,
      { character, positions: { player, monsters: { [id]: batPosition } }, intent: {} },
      rng,
    );
  }
  return { initial, bat, step, windup: step(initial, 0).state };
}

test("穴蝠咬擊等滿 400 ms，使用結算當幀的距離與礦柱遮擋", () => {
  const { bat, step, windup } = encounter();
  expect(windup.monsters[bat.id]?.melee?.phase).toBe("windup");
  const waiting = step(windup, 399);
  expect(waiting.events).toEqual([]);
  expect(step(waiting.state, 1).events).toEqual([{ type: "player-hurt", damage: 7 }]);
  expect(step(waiting.state, 1, { x: 564, y: 596 }).events).toEqual([]);
  expect(step(waiting.state, 1, { x: 550, y: 572 }).events).toEqual([]);
});

test("角色進入安全區時不受咬擊，留在安全區也不會引發起手", () => {
  // Move the entrance beside the bat so this scenario exercises safety within the leash.
  const { bat, initial, step, windup } = encounter({
    ...abandonedMine,
    entrance: { x: 546, y: 606, width: 20, height: 30 },
  });
  expect(windup.monsters[bat.id]?.melee?.phase).toBe("windup");
  const player = { x: 548, y: 612 };
  expect(step(windup, 400, player).events).toEqual([]);
  expect(step(initial, 0, player).state.monsters[bat.id]?.melee).toBeUndefined();
});

test("越過追擊上限可取消同一幀的咬擊", () => {
  const { bat, step, windup } = encounter();
  const pastLeash = step(windup, 400, { x: 415, y: 857 }, { x: 400, y: 835 });
  expect(pastLeash.events).toEqual([]);
  expect(pastLeash.state.monsters[bat.id]?.returnTarget).toEqual({ x: 400, y: 350 });
  expect(pastLeash.state.monsters[bat.id]?.melee).toBeUndefined();
});

test("穴蝠兩次咬擊起手相隔至少 1500 ms", () => {
  const { bat, step, windup } = encounter();
  const settled = step(windup, 450).state;
  expect(settled.monsters[bat.id]?.melee?.phase).toBe("cooldown");
  const early = step(settled, 1049).state;
  expect(early.monsters[bat.id]?.melee?.phase).toBe("cooldown");
  expect(step(early, 1).state.monsters[bat.id]?.melee?.phase).toBe("windup");
});

test("兩側與北端各區配置一隻穴蝠，預覽合併掉落且入口仍可單獵礦甲蟲", () => {
  const batZones = abandonedMine.spawnZones.filter(({ kind }) => kind.name === "穴蝠");
  expect(batZones).toEqual(
    [
      [320, 290],
      [1120, 290],
      [420, 90],
      [1020, 90],
    ].map(([x, y]) => expect.objectContaining({ x, y, width: 160, height: 120, count: 1 })),
  );
  const { initial } = encounter();
  expect(initial.monsters.filter(({ kind }) => kind.name === "穴蝠")).toHaveLength(4);
  expect(initial.monsters.filter(({ kind }) => kind.name === "礦甲蟲")).toHaveLength(8);
  for (const zone of abandonedMine.spawnZones) {
    // Both mine monster bodies extend at most 11 px from their spawn center.
    expect(zone.x - 11).toBeGreaterThanOrEqual(0);
    expect(zone.y - 11).toBeGreaterThanOrEqual(0);
    expect(zone.x + zone.width + 11).toBeLessThanOrEqual(1600);
    expect(zone.y + zone.height + 11).toBeLessThanOrEqual(1200);
    for (const obstacle of [...abandonedMine.obstacles, abandonedMine.entrance]) {
      expect(
        zone.x + zone.width + 11 <= obstacle.x ||
          zone.x - 11 >= obstacle.x + obstacle.width ||
          zone.y + zone.height + 11 <= obstacle.y ||
          zone.y - 11 >= obstacle.y + obstacle.height,
      ).toBe(true);
    }
  }
  const south = abandonedMine.spawnZones[0];
  for (const zone of batZones) {
    expect(
      Math.hypot(
        Math.max(0, south.x - zone.x - zone.width, zone.x - south.x - south.width),
        south.y - zone.y - zone.height,
      ),
    ).toBeGreaterThan(240);
  }
  const [center, left, right] = abandonedMine.obstacles;
  expect(center.x - (left.x + left.width)).toBe(152);
  expect(right.x - (center.x + center.width)).toBe(152);
  const preview = huntingGroundPreviews.find(({ id }) => id === abandonedMine.id);
  expect(preview?.monsters).toEqual(["礦甲蟲", "穴蝠"]);
  expect(preview?.drops.filter((name) => name === "礦石")).toEqual(["礦石"]);
  expect(preview?.drops).toContain("皮甲");
});

function huntBat(oreRoll: number, armorRoll: number) {
  const leveled = gainHuntReward(character, { baseExperience: 90, jobExperience: 0, money: 0 });
  const player = withCharacterStats({
    ...leveled,
    stats: { str: 8, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  });
  expect(player.baseLevel).toBe(3);
  const { bat } = encounter();
  let state = createHunt(player, abandonedMine);
  const { spawnPosition } = bat;
  const positions = {
    player: { x: spawnPosition.x + 42, y: spawnPosition.y },
    monsters: { [bat.id]: spawnPosition },
  };
  const roll = (_monster: typeof bat, item: { category: string }) =>
    item.category === "material" ? oreRoll : armorRoll;
  for (const remaining of [17, 4]) {
    const result = advanceHunt(
      state,
      550,
      { character: player, positions, intent: { basicAttack: true } },
      rng,
      { roll },
    );
    expect(result.state.monsters[bat.id]?.health).toBe(remaining);
    expect(result.events.find(({ type }) => type === "kill")).toBeUndefined();
    state = result.state;
  }
  const killed = advanceHunt(
    state,
    550,
    { character: player, positions, intent: { basicAttack: true } },
    rng,
    { roll },
  );
  expect(killed.state.monsters[bat.id]?.health).toBe(0);
  return { bat, killed, player };
}

test.each([
  { oreRoll: 0.199, armorRoll: 0.099, drops: ["礦石", "皮甲"] },
  { oreRoll: 0.199, armorRoll: 0.1, drops: ["礦石"] },
  { oreRoll: 0.2, armorRoll: 0.099, drops: ["皮甲"] },
  { oreRoll: 0.2, armorRoll: 0.1, drops: [] },
])("舊刀三刀擊殺穴蝠，依各自擲骰掉落 $drops", ({ oreRoll, armorRoll, drops }) => {
  const { killed } = huntBat(oreRoll, armorRoll);
  expect(killed.events).toContainEqual(
    expect.objectContaining({
      type: "kill",
      reward: { baseExperience: 8, jobExperience: 5, money: 2 },
    }),
  );
  expect(killed.state.groundDrops.map(({ item }) => item.name)).toEqual(drops);
  expect(killed.events.some(({ type }) => type === "pickup")).toBe(false);
});

test("十秒後依序嘗試原出生點、最遠角，貼近整區時延後補生", () => {
  const { bat, killed, player } = huntBat(0.5, 0.5);
  const step = (state: HuntState, dt: number, position: Point) =>
    advanceHunt(
      state,
      dt,
      { character: player, positions: { player: position, monsters: {} }, intent: {} },
      rng,
    );
  const away = { x: 800, y: 340 };
  const waiting = step(killed.state, 9999, away);
  expect(waiting.events).toEqual([]);
  expect(step(waiting.state, 1, away).events).toContainEqual({
    type: "respawn",
    target: bat.id,
    position: { x: 360, y: 330 },
  });
  expect(step(waiting.state, 1, { x: 560, y: 330 }).events).toContainEqual({
    type: "respawn",
    target: bat.id,
    position: { x: 320, y: 410 },
  });
  const near = step(waiting.state, 1, { x: 400, y: 350 });
  expect(near.events).toEqual([]);
  expect(step(near.state, 16, away).events).toContainEqual({
    type: "respawn",
    target: bat.id,
    position: { x: 360, y: 330 },
  });
});
