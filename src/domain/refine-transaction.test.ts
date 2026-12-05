import { expect, test, vi } from "vitest";
import { changeEquipment, createCharacter, withCharacterStats } from "./character";
import type { RefineLevel } from "./inventory";
import { leatherArmorS1, mineBladeS1, ore, tidePriestCard } from "./items";
import { settleTownTransaction } from "./town-transaction";

function withMineBlade(refine: RefineLevel = 1, money = 250, ores = 4) {
  const character = createCharacter();
  return withCharacterStats({
    ...character,
    money,
    baseLevel: 14,
    inventory: {
      ...character.inventory,
      materials: { [ore.id]: ores },
      equipment: [
        ...character.inventory.equipment,
        { id: 3, kindId: mineBladeS1.id, refine, sockets: [tidePriestCard.id] },
      ],
    },
    equipped: { ...character.equipped, weapon: 3 },
    nextEquipmentId: 4,
  });
}

test.each([
  { roll: 0.79, expectedRefine: 2, outcomeType: "refined", attack: 88 },
  { roll: 0.8, expectedRefine: 1, outcomeType: "refine-no-upgrade", attack: 87 },
])("+1 潮祭卡礦刀［1］擲到 $roll 時只扣一次費用，保留實例和卡", (scenario) => {
  const { roll, expectedRefine, outcomeType, attack } = scenario;
  const previous = withMineBlade();
  const next = vi.fn(() => roll);
  const { character, outcome } = settleTownTransaction(
    previous,
    { type: "refine", equipmentId: 3, from: 1 },
    { next },
  );

  expect(outcome.type).toBe(outcomeType);
  expect(next).toHaveBeenCalledTimes(1);
  expect(character.money).toBe(150);
  expect(character.inventory.materials).toEqual({ [ore.id]: 2 });
  expect(character.inventory.equipment[2]).toEqual({
    id: 3,
    kindId: mineBladeS1.id,
    refine: expectedRefine,
    sockets: [tidePriestCard.id],
  });
  expect(character.equipped.weapon).toBe(3);
  expect(character.attack).toBe(attack);
  expect(previous.inventory.equipment[2]?.refine).toBe(1);
});

test.each([
  {
    scenario: "只剩 99 金",
    character: withMineBlade(1, 99),
    equipmentId: 3,
    from: 1,
    outcome: { type: "insufficient-money", missing: 1 },
  },
  {
    scenario: "只剩 1 礦石",
    character: withMineBlade(1, 250, 1),
    equipmentId: 3,
    from: 1,
    outcome: { type: "insufficient-ore", missing: 1 },
  },
  {
    scenario: "已達上限",
    character: withMineBlade(3),
    equipmentId: 3,
    from: 3,
    outcome: { type: "refine-cap" },
  },
  {
    scenario: "起始精煉值已過期",
    character: withMineBlade(2),
    equipmentId: 3,
    from: 1,
    outcome: { type: "refine-quote-changed" },
  },
  {
    scenario: "找不到實例",
    character: withMineBlade(),
    equipmentId: 4,
    from: 1,
    outcome: { type: "refine-quote-changed" },
  },
] as const)("$scenario 時保留原狀且不擲骰", ({ character, equipmentId, from, outcome }) => {
  const next = vi.fn(() => 0);
  const settlement = settleTownTransaction(
    character,
    { type: "refine", equipmentId, from },
    { next },
  );
  expect(settlement.character).toBe(character);
  expect(settlement.outcome).toEqual(outcome);
  expect(next).not.toHaveBeenCalled();
});

test.each([
  { roll: 0.59, refine: 3, wornDefense: 7 },
  { roll: 0.6, refine: 2, wornDefense: 6 },
])("另一件同款防具擲到 $roll，待換穿後採用該件精煉值", ({ roll, refine, wornDefense }) => {
  const fresh = withMineBlade();
  const previous = withCharacterStats({
    ...fresh,
    inventory: {
      ...fresh.inventory,
      equipment: [
        ...fresh.inventory.equipment,
        { id: 4, kindId: leatherArmorS1.id, refine: 0, sockets: [null] },
        { id: 5, kindId: leatherArmorS1.id, refine: 2, sockets: [null] },
      ],
    },
    equipped: { ...fresh.equipped, armor: 4 },
    nextEquipmentId: 6,
  });
  const { character } = settleTownTransaction(
    previous,
    { type: "refine", equipmentId: 5, from: 2 },
    { next: () => roll },
  );
  expect(character.money).toBe(100);
  expect(character.inventory.materials).toEqual({ [ore.id]: 1 });
  expect(character.inventory.equipment[3]?.refine).toBe(0);
  expect(character.inventory.equipment[4]?.refine).toBe(refine);
  expect(character.defense).toBe(4);
  expect(changeEquipment(character, 5, "equip").defense).toBe(wornDefense);
});
