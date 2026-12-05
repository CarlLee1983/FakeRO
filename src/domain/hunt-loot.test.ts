import { expect, expectTypeOf, test } from "vitest";
import { createCharacter, gainHuntReward } from "./character";
import { advanceHunt, createHunt, type HuntState, type LootRng } from "./hunt";
import { grassRat, meadow } from "./meadow";

import type { DropTable } from "./monster-loot";

test("掉落表最多八格", () => {
  const pair = grassRat.drops.entries;
  const eight = [...pair, ...pair, ...pair, ...pair] as const;
  const nine = [...eight, pair[0]] as const;

  expectTypeOf(eight).toExtend<DropTable["entries"]>();
  expectTypeOf(nine).not.toExtend<DropTable["entries"]>();
});

const character = createCharacter();
const player = { x: 410, y: 365 };
const fallen = { x: 440, y: 365 };
const noDrop = { next: () => 0.5 };
const noLoot = { roll: () => 0.9 };

function killRat(state: HuntState, target: number, rng: LootRng) {
  const frame = {
    character,
    positions: { player, monsters: { [target]: fallen } },
    intent: { basicAttack: true },
  };
  return advanceHunt(state, 1294, frame, noDrop, rng);
}

test.each([
  { rolls: [0.5999, 0.0012], drops: ["rat-tail", "grass-rat-card"] },
  { rolls: [0.6, 0.0012], drops: ["grass-rat-card"] },
  { rolls: [0.5999, 0.0013], drops: ["rat-tail"] },
  { rolls: [0.6, 0.0013], drops: [] },
])("草鼠依鼠尾 60%、草鼠卡 0.13% 的獨立機率掉落（亂數 $rolls）", ({ rolls, drops }) => {
  const sequence = rolls.values();
  const killed = killRat(createHunt(character, meadow), 0, {
    roll(monster) {
      expect(monster.id).toBe(0);
      expect(monster.kind.id).toBe("grass-rat");
      const draw = sequence.next();
      if (draw.done) throw new Error("每個掉落項目只擲骰一次");
      return draw.value;
    },
  });
  expect(killed.events).toContainEqual(
    expect.objectContaining({
      type: "kill",
      reward: { baseExperience: 5, jobExperience: 6 },
    }),
  );
  const kill = killed.events.find((event) => event.type === "kill");
  if (!kill) throw new Error("預期擊殺草鼠");
  expect(gainHuntReward({ ...character, money: 10 }, kill.reward).money).toBe(10);
  expect(killed.events.some(({ type }) => type === "pickup")).toBe(false);
  expect(killed.state.groundDrops.map(({ item }) => item.id)).toEqual(drops);
  expect(killed.state.groundDrops.every(({ position }) => position === fallen)).toBe(true);
  expect(sequence.next().done).toBe(true);
});

test("角色指定拾取時需在 64px 內，且同一件掉落只拾取一次", () => {
  const rng = { roll: () => 0 };
  const killed = killRat(createHunt(character, meadow), 0, rng);
  const advanceWalking = (state: HuntState, x: number) =>
    advanceHunt(
      state,
      16,
      {
        character,
        positions: { player: { x, y: fallen.y }, monsters: {} },
        pickupCandidates: new Set(state.groundDrops),
        intent: {},
      },
      noDrop,
    );
  const outside = advanceWalking(killed.state, 504.01);
  expect(outside.events).toEqual([]);
  expect(outside.state.groundDrops).toHaveLength(2);

  const inside = advanceWalking(outside.state, 504);
  expect(inside.events).toMatchObject([
    {
      type: "pickup",
      drop: { item: { category: "material", id: "rat-tail", name: "鼠尾" }, position: fallen },
    },
    {
      type: "pickup",
      drop: { item: { category: "card", id: "grass-rat-card", name: "草鼠卡" }, position: fallen },
    },
  ]);
  expect(inside.state.groundDrops).toEqual([]);
  expect(advanceWalking(inside.state, 503).events).toEqual([]);
});

test("經過掉落物不會拾取，指定的掉落物也不能隔牆拾取", () => {
  const killed = killRat(createHunt(character, meadow), 0, { roll: () => 0 }).state;
  const selected = killed.groundDrops[0];
  if (!selected) throw new Error("預期有鼠尾掉落");
  const frame = { character, positions: { player, monsters: {} }, intent: {} };
  const walking = advanceHunt(killed, 16, frame, noDrop);
  expect(walking.events).toEqual([]);
  expect(walking.state.groundDrops).toEqual(killed.groundDrops);

  const blockedGround = { ...meadow, obstacles: [{ x: 422, y: 348, width: 7, height: 50 }] };
  const pickup = { ...frame, pickupCandidates: new Set([selected]) };
  const blocked = advanceHunt({ ...killed, ground: blockedGround }, 16, pickup, noDrop);
  expect(blocked.events).toEqual([]);
  expect(blocked.state.groundDrops).toEqual(killed.groundDrops);

  const reachable = advanceHunt(killed, 16, pickup, noDrop);
  expect(reachable.events).toEqual([{ type: "pickup", drop: selected }]);
  expect(reachable.state.groundDrops).toEqual(killed.groundDrops.slice(1));
});

test("草鼠死後滿 10 秒才補生，角色距原位置過近時改在同一區的安全位置補生", () => {
  const killed = killRat(createHunt(character, meadow), 0, noLoot);
  const nearbyPlayer = { x: 400, y: 200 };
  const frame = { character, positions: { player: nearbyPlayer, monsters: {} }, intent: {} };
  const early = advanceHunt(killed.state, 9999, frame, noDrop);
  expect(early.state.monsters[0]?.health).toBe(0);
  expect(early.events).toEqual([]);

  const ready = advanceHunt(early.state, 1, frame, noDrop);
  expect(ready.state.monsters[0]?.health).toBe(16);
  const respawn = ready.events.find((event) => event.type === "respawn");
  expect(respawn).toMatchObject({ type: "respawn", target: 0 });
  if (!respawn) {
    throw new Error("預期草鼠補生");
  }
  expect(respawn.position.x).toBeGreaterThanOrEqual(380);
  expect(respawn.position.x).toBeLessThanOrEqual(580);
  expect(respawn.position.y).toBeGreaterThanOrEqual(170);
  expect(respawn.position.y).toBeLessThanOrEqual(330);
  expect(
    Math.hypot(respawn.position.x - nearbyPlayer.x, respawn.position.y - nearbyPlayer.y),
  ).toBeGreaterThan(200);
});

test("整個補生區都在角色 200px 內時，保持死亡直到有安全位置", () => {
  const killed = killRat(createHunt(character, meadow), 0, noLoot);
  const blocked = advanceHunt(
    killed.state,
    10_000,
    {
      character,
      positions: { player: { x: 480, y: 250 }, monsters: {} },
      intent: {},
    },
    noDrop,
  );
  expect(blocked.state.monsters[0]?.health).toBe(0);
  expect(blocked.events).toEqual([]);

  const cleared = advanceHunt(
    blocked.state,
    16,
    {
      character,
      positions: { player: { x: 80, y: 600 }, monsters: {} },
      intent: {},
    },
    noDrop,
  );
  expect(cleared.events).toEqual([
    { type: "respawn", target: 0, position: { x: 430, y: 170 + 160 / 3 } },
  ]);
});
