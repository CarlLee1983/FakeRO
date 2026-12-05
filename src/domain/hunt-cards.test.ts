import { expect, test } from "vitest";
import {
  monsterBasicAttacker,
  monsterBasicDefender,
  playerBasicAttacker,
  playerBasicDefender,
  rollBasicAttack,
} from "./basic-combat";
import {
  changeEquipment,
  characterCombatStats,
  createCharacter,
  gainEquipment,
  withCharacterStats,
} from "./character";
import { hurtPlayer } from "./damage";
import { advanceHunt, createHunt } from "./hunt";
import {
  type CardDefinition,
  type EquipmentDefinition,
  grassRatCard,
  ironShieldS1,
  leatherArmorS1,
  mineBladeS1,
  oreBeetleCard,
  tidePriestCard,
} from "./items";
import { grassRat } from "./meadow";
import { abandonedMine } from "./mine";
import { settleTownTransaction } from "./town-transaction";

function equip(kind: EquipmentDefinition, baseLevel: number) {
  const starter = withCharacterStats({ ...createCharacter(), baseLevel });
  const equipmentId = starter.nextEquipmentId;
  const holding = gainEquipment(starter, kind);
  const character = changeEquipment(holding, equipmentId, "equip");
  expect(character).not.toBe(holding);
  return { character, equipmentId };
}

function equipWithCard(kind: EquipmentDefinition, card: CardDefinition, baseLevel: number) {
  const { character, equipmentId } = equip(kind, baseLevel);
  const supplied = {
    ...character,
    inventory: { ...character.inventory, cards: { [card.id]: 1 } },
  };
  const result = settleTownTransaction(
    supplied,
    {
      type: "insert-card",
      equipmentId,
      socketIndex: 0,
      cardId: card.id,
    },
    { next: () => 0 },
  );
  expect(result.outcome).toEqual({ type: "inserted-card" });
  return result.character;
}

test("身體草鼠卡立即增加 VIT、軟 DEF 與 HP 上限，卸下後還原", () => {
  const character = equipWithCard(leatherArmorS1, grassRatCard, 2);
  expect(character.stats.vit).toBe(1);
  expect(characterCombatStats(character)).toMatchObject({ hardDef: 3, softDef: 2 });
  expect(character.maxHealth).toBe(161);
  const attacker = monsterBasicAttacker({ ...grassRat, attackRange: { min: 20, max: 20 } });
  expect(rollBasicAttack(attacker, playerBasicDefender(character, 1), { next: () => 0.5 })).toEqual(
    {
      type: "hit",
      damage: 17,
    },
  );
  const bare = changeEquipment(character, character.nextEquipmentId - 1, "unequip");
  expect(characterCombatStats(bare)).toMatchObject({ hardDef: 0, softDef: 1 });
  expect(bare.maxHealth).toBe(60);
});

test("甲蟲卡減少中型怪的傷害 15% 並保留最低 1 點", () => {
  const armored = equipWithCard(ironShieldS1, oreBeetleCard, 16);
  const damage = (size: "small" | "medium" | "large", damage: number) =>
    hurtPlayer(100, armored, {
      monsterSize: size,
      damage,
      attacker: { id: 0, facing: { x: 1, y: 0 } },
    }).health;
  expect(damage("medium", 20)).toBe(83);
  expect(damage("small", 20)).toBe(80);
  expect(damage("large", 20)).toBe(80);
  expect(damage("medium", 1)).toBe(99);
});

test("已穿戴甲蟲卡會降低中型怪物的實際普攻傷害", () => {
  const armored = equip(ironShieldS1, 16).character;
  const hit = (character: ReturnType<typeof createCharacter>) => {
    const hunt = createHunt(character, abandonedMine);
    return advanceHunt(
      {
        ...hunt,
        monsters: hunt.monsters.map((monster) =>
          monster.id === 0 ? { ...monster, provoked: true } : monster,
        ),
      },
      0,
      {
        character,
        positions: { player: { x: 800, y: 882 }, monsters: { 0: { x: 800, y: 850 } } },
        intent: {},
      },
      { next: () => 0.5 },
    ).events;
  };
  expect(hit(armored)).toContainEqual({ type: "player-hurt", damage: 10 });
  expect(hit(equipWithCard(ironShieldS1, oreBeetleCard, 16))).toContainEqual({
    type: "player-hurt",
    damage: 8,
  });
});

test("潮祭卡只對火屬性怪物增加 20% 普攻傷害", () => {
  const armed = equipWithCard(mineBladeS1, tidePriestCard, 14);
  const attack = (character: ReturnType<typeof createCharacter>, element: "fire" | "water") =>
    rollBasicAttack(
      playerBasicAttacker(character),
      monsterBasicDefender({
        ...grassRat,
        element,
        hardDef: 0,
        stats: { ...grassRat.stats, vit: 0 },
      }),
      { next: () => 0 },
    );
  expect(attack(armed, "fire")).toEqual({ type: "critical", damage: 76 });
  expect(attack(armed, "water")).toEqual({ type: "critical", damage: 64 });
});
