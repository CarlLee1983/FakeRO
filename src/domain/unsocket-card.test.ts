import { expect, test } from "vitest";
import { type Character, createCharacter } from "./character";
import { createEquipment } from "./inventory";
import { mineBladeS1, oreBeetleCard, tidePriestCard } from "./items";
import { settleTownTransaction, type TownTransaction } from "./town-transaction";

const unsocket = {
  type: "unsocket-card",
  equipmentId: 3,
  socketIndex: 0,
  cardId: tidePriestCard.id,
} as const;

function settle(character: Character, transaction: TownTransaction) {
  return settleTownTransaction(character, transaction, {
    next: () => {
      throw new Error("Card transactions should never roll refinement RNG");
    },
  });
}

function equippedBlades(money = 10): Character {
  const fresh = createCharacter();
  return {
    ...fresh,
    money,
    baseLevel: 14,
    equipped: { ...fresh.equipped, weapon: 3 },
    nextEquipmentId: 5,
    inventory: {
      ...fresh.inventory,
      equipment: [
        ...fresh.inventory.equipment,
        { id: 3, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
        createEquipment(4, mineBladeS1),
      ],
    },
  };
}

test("付 10 金清空指定裝備的洞，完整返還一張卡且保留穿戴與精煉", () => {
  const previous = equippedBlades();
  const result = settle(previous, unsocket);

  expect(result.outcome).toEqual({ type: "unsocketed-card" });
  expect(result.character).toMatchObject({
    money: 0,
    equipped: { weapon: 3, armor: 2 },
    inventory: {
      cards: { [tidePriestCard.id]: 1 },
      equipment: [
        { id: 1, sockets: [] },
        { id: 2, sockets: [] },
        { id: 3, refine: 2, sockets: [null] },
        { id: 4, refine: 0, sockets: [null] },
      ],
    },
  });
  expect(previous.money).toBe(10);
  expect(previous.inventory.equipment[2]?.sockets).toEqual([tidePriestCard.id]);
  expect(previous.inventory.cards).toEqual({});
});

test.each([
  ["錢不夠", { ...unsocket }, 9, { type: "insufficient-money", missing: 1 }],
  ["指定裝備不存在", { ...unsocket, equipmentId: 5 }, 10, { type: "missing-equipment" }],
  ["無洞", { ...unsocket, equipmentId: 1 }, 10, { type: "missing-socket" }],
  ["空洞", { ...unsocket, equipmentId: 4 }, 10, { type: "empty-socket" }],
  ["預覽卡片已變更", { ...unsocket, cardId: oreBeetleCard.id }, 10, { type: "changed-socket" }],
] as const)("%s 時保留交易前狀態", (_reason, transaction, money, outcome) => {
  const previous = equippedBlades(money);
  expect(settle(previous, transaction)).toEqual({ character: previous, outcome });
});

test("卡片堆疊達存檔整數上限時保留原洞與金錢", () => {
  const fresh = equippedBlades();
  const previous = {
    ...fresh,
    inventory: { ...fresh.inventory, cards: { [tidePriestCard.id]: Number.MAX_SAFE_INTEGER } },
  };
  expect(settle(previous, unsocket)).toEqual({
    character: previous,
    outcome: { type: "card-capacity" },
  });
});

test.each(["empty", "full"] as const)("拔回一張卡後轉插到 %s 的同款礦刀", (target) => {
  const fresh = equippedBlades();
  const originalSocket = target === "full" ? tidePriestCard.id : null;
  const previous = {
    ...fresh,
    inventory: {
      ...fresh.inventory,
      equipment: fresh.inventory.equipment.map((item) =>
        item.id === 4 ? { ...item, sockets: [originalSocket] } : item,
      ),
    },
  };
  const removed = settle(previous, unsocket).character;
  const transfer = settle(removed, {
    ...unsocket,
    type: "insert-card",
    equipmentId: 4,
  });
  expect(transfer.character).toMatchObject({
    money: 0,
    equipped: { weapon: 3, armor: 2 },
    inventory: {
      equipment: [
        { id: 1, sockets: [] },
        { id: 2, sockets: [] },
        { id: 3, refine: 2, sockets: [null] },
        { id: 4, refine: 0, sockets: [tidePriestCard.id] },
      ],
    },
  });
  expect(transfer.character.inventory.cards).toEqual(
    target === "full" ? { [tidePriestCard.id]: 1 } : {},
  );
  expect(transfer.outcome.type).toBe(target === "full" ? "occupied-socket" : "inserted-card");
  if (target === "full") expect(transfer.character).toBe(removed);
});
