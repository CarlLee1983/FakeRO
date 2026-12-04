import { expect, test } from "vitest";
import { createCharacter, gainHuntReward, gainLoot, withCharacterStats } from "./character";
import { advanceHunt, createHunt, type HuntState, type LootRng } from "./hunt";
import { mineBlade, ore, oreBeetleCard } from "./items";
import { abandonedMine } from "./mine";

const leveled = gainHuntReward(createCharacter(), {
  baseExperience: 90,
  jobExperience: 0,
  money: 0,
});
const character = withCharacterStats({
  ...leveled,
  stats: { str: 16, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
});
const fallen = { x: 760, y: 830 };
const worldRng = { next: () => 0.5 };

function killBeetle(lootRng: LootRng) {
  const frame = {
    character,
    positions: { player: { x: 760, y: 865 }, monsters: { 0: fallen } },
    intent: { basicAttack: true },
  };
  let result = advanceHunt(createHunt(character, abandonedMine), 0, frame, worldRng, lootRng);
  for (let swing = 1; swing < 7; swing += 1) {
    expect(result.events.some(({ type }) => type === "kill")).toBe(false);
    result = advanceHunt(result.state, 550, frame, worldRng, lootRng);
  }
  return result;
}

test.each([
  { rolls: [0.3999, 0.0799, 0.0199], drops: [ore.id, mineBlade.id, oreBeetleCard.id] },
  { rolls: [0.3999, 0.08, 0.02], drops: [ore.id] },
  { rolls: [0.4, 0.0799, 0.02], drops: [mineBlade.id] },
  { rolls: [0.4, 0.08, 0.0199], drops: [oreBeetleCard.id] },
  { rolls: [0.4, 0.08, 0.02], drops: [] },
] as const)("礦甲蟲各自擲骰：礦石 40%、礦刀 8%、甲蟲卡 2%（亂數 $rolls）", ({ rolls, drops }) => {
  const draws = new Map<string, number>([
    [ore.id, rolls[0]],
    [mineBlade.id, rolls[1]],
    [oreBeetleCard.id, rolls[2]],
  ]);
  const result = killBeetle({
    roll(monster, item) {
      expect(monster.id).toBe(0);
      expect(monster.kind.id).toBe("mine-beetle");
      const value = draws.get(item.id);
      if (value === undefined) throw new Error(`非預期的掉落擲骰 ${item.id}`);
      draws.delete(item.id);
      return value;
    },
  });
  expect(draws.size).toBe(0);
  expect(result.events).toContainEqual(
    expect.objectContaining({
      type: "kill",
      reward: { baseExperience: 12, jobExperience: 8, money: 3 },
    }),
  );
  expect(result.events.some(({ type }) => type === "pickup")).toBe(false);
  expect(result.state.groundDrops.map(({ item }) => item.id)).toEqual(drops);
});

test("礦石和甲蟲卡走進 64 px 才拾取，兩者各自疊入背包", () => {
  const killed = killBeetle({ roll: (_monster, item) => (item.id === mineBlade.id ? 1 : 0) });
  const walk = (state: HuntState, x: number) =>
    advanceHunt(
      state,
      16,
      { character, positions: { player: { x, y: fallen.y }, monsters: {} }, intent: {} },
      worldRng,
    );
  const outside = walk(killed.state, 824.01);
  expect(outside.events).toEqual([]);
  expect(outside.state.groundDrops).toHaveLength(2);

  const inside = walk(outside.state, 824);
  const loot = inside.events.flatMap((event) => (event.type === "pickup" ? [event.drop.item] : []));
  expect(loot.map(({ id }) => id)).toEqual(["ore", "ore-beetle-card"]);
  const beforePickup = loot.reduce(gainLoot, character);
  const afterPickup = loot.reduce(gainLoot, beforePickup);
  expect(afterPickup.inventory.materials).toEqual({ [ore.id]: 2 });
  expect(afterPickup.inventory.cards).toEqual({ [oreBeetleCard.id]: 2 });
  expect(walk(inside.state, 823).events).toEqual([]);
});

test("同一次畫面更新內的後續物理步，保留還沒顯示的掉落", () => {
  const killed = killBeetle({ roll: (_monster, item) => (item.id === mineBlade.id ? 0 : 1) });
  const frame = { character, positions: { player: fallen, monsters: {} }, intent: {} };
  const sameRender = advanceHunt(
    killed.state,
    16,
    { ...frame, pickupCandidates: new Set() },
    worldRng,
  );
  expect(sameRender.events).toEqual([]);
  expect(sameRender.state.groundDrops).toEqual(killed.state.groundDrops);

  const afterRender = advanceHunt(
    sameRender.state,
    16,
    { ...frame, pickupCandidates: new Set(sameRender.state.groundDrops) },
    worldRng,
  );
  expect(afterRender.events).toEqual([{ type: "pickup", drop: killed.state.groundDrops[0] }]);
  expect(afterRender.state.groundDrops).toEqual([]);
});
