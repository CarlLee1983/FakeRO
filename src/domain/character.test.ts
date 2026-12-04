import { expect, test } from "vitest";
import { changeEquipment, createCharacter, gainEquipment, gainHuntReward } from "./character";
import { leatherArmor, mineBlade, oldBlade, redPotion } from "./items";
import { restoreCharacter, saveCharacter } from "./save-format";

test("新角色持有並穿戴舊刀 #1，且防具欄為空", () => {
  expect(createCharacter()).toMatchObject({
    stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    attack: 5,
    defense: 1,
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

test("卸下舊刀攻擊回到素質攻擊值，升級按當前穿戴重算 HP 與裝備加成", () => {
  const initial = createCharacter();
  const bare = changeEquipment(initial, 1, "unequip");
  // statusAtk(1,1,1)=1，無裝備
  expect(bare.attack).toBe(1);
  expect(changeEquipment(bare, 1, "equip").attack).toBe(5); // +4 (oldBlade)

  const withArmor = gainEquipment(initial, leatherArmor);
  const wearing = changeEquipment(withArmor, 2, "equip");
  // Level 2: maxHp = floor((40+10*2)*1.01) = floor(60.6) = 60
  // attack = statusAtk(1,1,1) + oldBlade(4) = 5（升等不影響素質攻擊）
  // defense = softDef(1) + leatherArmor(3+0) = 4
  expect(gainHuntReward(wearing, { baseExperience: 30, jobExperience: 0, money: 0 })).toMatchObject(
    {
      baseLevel: 2,
      attack: 5,
      defense: 4,
      maxHealth: 60,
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
