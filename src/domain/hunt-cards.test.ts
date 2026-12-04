import { expect, test } from "vitest";
import { changeEquipment, createCharacter, gainEquipment, withCharacterStats } from "./character";
import { hurtPlayer } from "./damage";
import { advanceHunt, createHunt } from "./hunt";
import type { RefineLevel } from "./inventory";
import {
  grassRatCard,
  leatherArmor,
  mineBlade,
  oreBeetleCard,
  tideBlade,
  tidePriestCard,
} from "./items";
import { meadow, thornBee } from "./meadow";
import { abandonedMine } from "./mine";
import { sunkenTemple, tideGuard } from "./temple";

const rng = { next: () => 0.5 };
const closeToRat = { player: { x: 368, y: 400 }, monsters: { 0: { x: 400, y: 400 } } };

test("草鼠卡只在穿戴的武器擊殺時回復 2 能量，29 點仍最多回到 30", () => {
  const adventurer = withCharacterStats({
    ...createCharacter(),
    stats: { str: 8, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  });
  const gained = gainEquipment(gainEquipment(adventurer, mineBlade), mineBlade);
  const withCards = {
    ...gained,
    inventory: {
      ...gained.inventory,
      cards: { [grassRatCard.id]: 1 },
      equipment: gained.inventory.equipment.map((item) =>
        item.id === 3 ? { ...item, sockets: [grassRatCard.id] } : item,
      ),
    },
  };
  const emptyBlade = changeEquipment(withCards, 2, "equip");
  const cardBlade = changeEquipment(emptyBlade, 3, "equip");
  const hunt = (character: typeof cardBlade, energy: number) =>
    advanceHunt(
      { ...createHunt(character, meadow), energy },
      0,
      { character, positions: closeToRat, intent: { basicAttack: true } },
      rng,
    );

  const plainKill = hunt(emptyBlade, 20);
  expect(plainKill.events).toContainEqual(expect.objectContaining({ type: "kill" }));
  expect(plainKill.state.energy).toBe(20);
  const cardKill = hunt(cardBlade, 20);
  expect(cardKill.events).toContainEqual(expect.objectContaining({ type: "kill" }));
  expect(cardKill.state.energy).toBe(22);
  expect(hunt(cardBlade, 29).state.energy).toBe(30);
  const withoutCard = {
    ...emptyBlade,
    inventory: { ...emptyBlade.inventory, cards: {}, equipment: gained.inventory.equipment },
  };
  expect(hunt(withoutCard, 20).state.energy).toBe(20);

  const noKill = hunt(
    withCharacterStats({ ...cardBlade, stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 } }),
    20,
  );
  expect(noKill.events).toContainEqual(expect.objectContaining({ type: "hit" }));
  expect(noKill.events).not.toContainEqual(expect.objectContaining({ type: "kill" }));
  expect(noKill.state.energy).toBe(20);

  const unworn = hunt(changeEquipment(cardBlade, 2, "equip"), 20);
  expect(unworn.events).toContainEqual(expect.objectContaining({ type: "kill" }));
  expect(unworn.state.energy).toBe(20);

  const spin = advanceHunt(
    { ...createHunt(cardBlade, meadow), energy: 20 },
    0,
    {
      character: cardBlade,
      positions: { ...closeToRat, monsters: { ...closeToRat.monsters, 1: { x: 400, y: 425 } } },
      intent: { spinAttack: true },
    },
    rng,
  );
  expect(spin.events.filter(({ type }) => type === "kill")).toHaveLength(2);
  expect(spin.state.energy).toBe(16);
});

test("穿戴潮祭卡的迴旋斬命中 90 px 的潮衛，110 px 仍在範圍外", () => {
  const emptyBlade = changeEquipment(gainEquipment(createCharacter(), tideBlade), 2, "equip");
  const cardBlade = {
    ...emptyBlade,
    inventory: {
      ...emptyBlade.inventory,
      equipment: emptyBlade.inventory.equipment.map((item) =>
        item.id === 2 ? { ...item, sockets: [tidePriestCard.id] } : item,
      ),
    },
  };
  const state = createHunt(emptyBlade, sunkenTemple);
  const [near, far] = state.monsters.filter(({ kind }) => kind.id === tideGuard.id);
  if (!near || !far) throw new Error("神殿缺少兩隻潮衛");
  const positions = {
    player: { x: 930, y: 840 },
    monsters: { [near.id]: { x: 840, y: 840 }, [far.id]: { x: 820, y: 840 } },
  };
  const cast = (character: typeof emptyBlade) =>
    advanceHunt(state, 0, { character, positions, intent: { spinAttack: true } }, rng).events;

  expect(cast(emptyBlade)).toEqual([{ type: "spin", radius: 80 }]);
  expect(cast(changeEquipment(cardBlade, 1, "equip"))).toEqual([{ type: "spin", radius: 80 }]);
  expect(cast(cardBlade)).toEqual([
    { type: "spin", radius: 100 },
    { type: "hit", target: near.id, damage: 74 },
    expect.objectContaining({ type: "kill", target: near.id }),
  ]);
});

function armoredCharacter(refine: RefineLevel, inserted: boolean) {
  const adventurer = gainEquipment(createCharacter(), leatherArmor);
  return changeEquipment(
    {
      ...adventurer,
      inventory: {
        ...adventurer.inventory,
        equipment: adventurer.inventory.equipment.map((item) =>
          item.id === 2 ? { ...item, refine, sockets: [inserted ? oreBeetleCard.id : null] } : item,
        ),
      },
    },
    2,
    "equip",
  );
}

test("礦甲蟲命中 6 點近戰傷害時，穿戴甲蟲卡結算為 4 點", () => {
  const charge = (character: ReturnType<typeof createCharacter>) => {
    const frame = {
      character,
      positions: { player: { x: 800, y: 895 }, monsters: { 0: { x: 800, y: 850 } } },
      intent: {},
      chargeGeometry: {
        player: { from: { x: 800, y: 882 }, to: { x: 800, y: 882 }, halfWidth: 13, halfHeight: 13 },
        monsters: { 0: { halfWidth: 11, halfHeight: 9 } },
      },
    };
    const provoked = advanceHunt(
      createHunt(character, abandonedMine),
      0,
      { ...frame, intent: { basicAttack: true } },
      rng,
    );
    const windup = advanceHunt(
      provoked.state,
      100,
      { ...frame, positions: { ...frame.positions, player: { x: 800, y: 925 } } },
      { next: () => 0.02 },
    );
    return advanceHunt(windup.state, 880, frame, rng);
  };

  expect(charge(armoredCharacter(1, false)).events).toContainEqual({
    type: "player-hurt",
    damage: 6,
  });
  expect(charge(armoredCharacter(1, true)).events).toContainEqual({
    type: "player-hurt",
    damage: 4,
  });
});

test("甲蟲卡保留 1 點傷害下限，非近戰與卸下的卡皆維持原傷害", () => {
  const character = armoredCharacter(1, true);
  expect(hurtPlayer(100, character, { type: "melee", damage: 1 })).toEqual({
    health: 99,
    events: [{ type: "player-hurt", damage: 1 }],
  });
  expect(hurtPlayer(100, character, { type: "non-melee", damage: 7 })).toEqual({
    health: 93,
    events: [{ type: "player-hurt", damage: 7 }],
  });
  expect(
    hurtPlayer(100, changeEquipment(character, 2, "unequip"), { type: "melee", damage: 7 }),
  ).toEqual({
    health: 93,
    events: [{ type: "player-hurt", damage: 7 }],
  });
});

test("草鼠反擊與刺蜂短衝沿用同一種近戰減傷", () => {
  const character = armoredCharacter(0, true);
  const ratAttack = {
    character,
    positions: closeToRat,
    intent: {},
  };
  const rats = createHunt(character, meadow);
  const strongerRat = {
    ...rats,
    monsters: rats.monsters.map((monster) =>
      monster.id === 0
        ? { ...monster, kind: { ...monster.kind, attackRange: { min: 8, max: 8 } } }
        : monster,
    ),
  };
  const ratStrike = advanceHunt(
    strongerRat,
    0,
    {
      ...ratAttack,
      intent: { basicAttack: true },
    },
    rng,
  );
  expect(ratStrike.events).toContainEqual({
    type: "player-hurt",
    damage: 4,
  });

  const bees = createHunt(character, meadow);
  const bee = bees.monsters.find(({ kind }) => kind.id === thornBee.id);
  if (!bee) throw new Error("風車草原缺少刺蜂");
  const inside = { x: bee.spawnPosition.x - 45, y: bee.spawnPosition.y };
  const beeAttack = {
    character,
    positions: { player: inside, monsters: { [bee.id]: bee.spawnPosition } },
    intent: {},
  };
  const beeWindup = advanceHunt(
    bees,
    100,
    { ...beeAttack, intent: { basicAttack: true } },
    { next: () => 0.02 },
  );
  const beeDashes = advanceHunt(beeWindup.state, 600, beeAttack, rng);
  const contact = {
    ...beeAttack,
    positions: { ...beeAttack.positions, monsters: { [bee.id]: inside } },
  };
  expect(advanceHunt(beeDashes.state, 180, contact, rng).events).toContainEqual({
    type: "player-hurt",
    damage: 1,
  });
});
