import { expect, test } from "vitest";
import { createCharacter, gainEquipment, gainHuntReward, withCharacterStats } from "./character";
import { leatherArmor, mineBlade, oldBlade, redPotion } from "./items";
import { restoreCharacter, saveCharacter } from "./save-format";

test("新角色持有並穿戴舊刀 #1，且防具欄為空", () => {
  expect(createCharacter()).toMatchObject({
    attack: 10,
    defense: 2,
    inventory: {
      materials: {},
      consumables: { [redPotion.id]: 3 },
      cards: {},
      equipment: [{ id: 1, kindId: oldBlade.id, refine: 0, sockets: [] }],
    },
    equipped: { weapon: 1, armor: null },
    nextEquipmentId: 2,
  });
});

test("卸下舊刀攻擊回到 6，升級按當前穿戴重算攻防", () => {
  const initial = createCharacter();
  const bare = withCharacterStats({ ...initial, equipped: { weapon: null, armor: null } });
  expect(bare.attack).toBe(6);
  expect(withCharacterStats({ ...bare, equipped: initial.equipped }).attack).toBe(10);

  const withArmor = gainEquipment(initial, leatherArmor);
  const wearing = withCharacterStats({ ...withArmor, equipped: { weapon: 1, armor: 2 } });
  expect(gainHuntReward(wearing, { baseExperience: 30, jobExperience: 0, money: 0 })).toMatchObject(
    {
      baseLevel: 2,
      attack: 11,
      defense: 5,
      maxHealth: 108,
    },
  );
});

test("重開後接續裝備編號，同款裝備各有一個空洞", () => {
  const first = gainEquipment(createCharacter(), mineBlade);
  const restored = restoreCharacter(saveCharacter(first));
  const second = gainEquipment(restored, mineBlade);
  expect(second.inventory.equipment.slice(1)).toEqual([
    { id: 2, kindId: mineBlade.id, refine: 0, sockets: [null] },
    { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
  ]);
  expect(second.nextEquipmentId).toBe(4);
  expect(first.nextEquipmentId).toBe(3);
});

test("發號會超出安全整數時保留角色與背包", () => {
  const canIssueLast = { ...createCharacter(), nextEquipmentId: Number.MAX_SAFE_INTEGER - 1 };
  const final = gainEquipment(canIssueLast, mineBlade);
  expect(final.inventory.equipment.at(-1)?.id).toBe(Number.MAX_SAFE_INTEGER - 1);
  expect(final.nextEquipmentId).toBe(Number.MAX_SAFE_INTEGER);
  expect(gainEquipment(final, mineBlade)).toBe(final);
});
