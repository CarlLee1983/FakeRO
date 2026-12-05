import { expect, test } from "vitest";
import { createCharacter, gainHuntReward, gainLoot, withCharacterStats } from "./character";
import { advanceHunt, createHunt, type HuntState, type LootRng } from "./hunt";
import { ironShieldS1, mineBladeS1, ore, oreBeetleCard } from "./items";
import { abandonedMine } from "./mine";
import { settleTownTransaction } from "./town-transaction";

const leveled = gainHuntReward(createCharacter(), {
  baseExperience: 90,
  jobExperience: 0,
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
  for (let swing = 1; swing < 4; swing += 1) {
    expect(result.events.some(({ type }) => type === "kill")).toBe(false);
    result = advanceHunt(result.state, 1294, frame, worldRng, lootRng);
  }
  return result;
}

test.each([
  {
    rolls: [0.6499, 0.0149, 0.0039, 0.0099],
    drops: ["ore", "mine-blade-s1", "ore-beetle-card", "iron-shield-s1"],
  },
  { rolls: [0.6499, 0.015, 0.004, 0.01], drops: ["ore"] },
  { rolls: [0.65, 0.0149, 0.004, 0.01], drops: ["mine-blade-s1"] },
  { rolls: [0.65, 0.015, 0.0039, 0.01], drops: ["ore-beetle-card"] },
  { rolls: [0.65, 0.015, 0.004, 0.0099], drops: ["iron-shield-s1"] },
  { rolls: [0.65, 0.015, 0.004, 0.01], drops: [] },
] as const)(
  "礦甲蟲各自擲骰：礦石 65%、礦刀［1］1.5%、甲蟲卡 0.4%、鐵盾［1］1%（$rolls）",
  ({ rolls, drops }) => {
    const draws = new Map<string, number>([
      [ore.id, rolls[0]],
      [mineBladeS1.id, rolls[1]],
      [oreBeetleCard.id, rolls[2]],
      [ironShieldS1.id, rolls[3]],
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
        reward: { baseExperience: 12, jobExperience: 8 },
      }),
    );
    expect(result.events.some(({ type }) => type === "pickup")).toBe(false);
    expect(result.state.groundDrops.map(({ item }) => item.id)).toEqual(drops);
  },
);

test("礦石和甲蟲卡走進 64 px 才拾取，兩者各自疊入背包", () => {
  const killed = killBeetle({
    roll: (_monster, item) => (item.id === ore.id || item.id === oreBeetleCard.id ? 0 : 1),
  });
  const walk = (state: HuntState, x: number) =>
    advanceHunt(
      state,
      16,
      {
        character,
        positions: { player: { x, y: fallen.y }, monsters: {} },
        pickupCandidates: new Set(state.groundDrops),
        intent: {},
      },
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
  const killed = killBeetle({ roll: (_monster, item) => (item.id === mineBladeS1.id ? 0 : 1) });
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

test("拾取礦甲蟲的鐵盾［1］與甲蟲卡後，可在鐵匠處插卡", () => {
  const killed = killBeetle({
    roll: (_monster, { id }) => (id === "iron-shield-s1" || id === "ore-beetle-card" ? 0 : 1),
  });
  const pickedUp = advanceHunt(
    killed.state,
    16,
    {
      character,
      positions: { player: fallen, monsters: {} },
      pickupCandidates: new Set(killed.state.groundDrops),
      intent: {},
    },
    worldRng,
  );
  const loot = pickedUp.events.flatMap((event) =>
    event.type === "pickup" ? [event.drop.item] : [],
  );
  const withLoot = loot.reduce(gainLoot, character);
  const shield = withLoot.inventory.equipment.find(({ kindId }) => kindId === ironShieldS1.id);
  if (!shield) throw new Error("預期拾取鐵盾［1］");

  const result = settleTownTransaction(
    withLoot,
    { type: "insert-card", equipmentId: shield.id, socketIndex: 0, cardId: oreBeetleCard.id },
    worldRng,
  );
  expect(result.outcome).toEqual({ type: "inserted-card" });
  expect(result.character.inventory.cards).toEqual({});
  expect(result.character.inventory.equipment.find(({ id }) => id === shield.id)).toMatchObject({
    sockets: ["ore-beetle-card"],
  });
});
