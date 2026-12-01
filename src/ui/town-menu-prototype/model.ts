import { useRef, useState } from "preact/hooks";

export type Slot = "weapon" | "armor";
export const slots: Slot[] = ["weapon", "armor"];
export const slotNames = { weapon: "武器", armor: "防具" };

export const cards = {
  mouse: { name: "草鼠卡", slot: "weapon", effect: "每次擊殺回復 2 能量（上限 30）" },
  beetle: { name: "甲蟲卡", slot: "armor", effect: "受到的近戰傷害減少 20%" },
} as const;

export type Card = keyof typeof cards;

export const materials = {
  tail: { name: "鼠尾", price: 1 },
  stinger: { name: "蜂針", price: 2 },
  ore: { name: "礦石", price: 5 },
} as const;

export type Material = keyof typeof materials;
export const materialIds: Material[] = ["tail", "stinger", "ore"];
export const cardIds: Card[] = ["mouse", "beetle"];

const equipmentTypes = {
  blade: { name: "礦刀", slot: "weapon", attack: 8, defense: 0 },
  coat: { name: "皮甲", slot: "armor", attack: 0, defense: 3 },
} as const;

type EquipmentId = "blade-a" | "blade-b" | "coat-a";
export type Equipment = {
  id: EquipmentId;
  type: keyof typeof equipmentTypes;
  mark: string;
  refine: number;
  holes: (Card | null)[];
};

export function equipmentSlot(item: Equipment) {
  return equipmentTypes[item.type].slot;
}

export function equipmentLabel(item: Equipment) {
  return `+${item.refine} ${equipmentTypes[item.type].name}${item.mark ? ` ${item.mark}` : ""}`;
}

export function itemStats(item: Equipment) {
  const type = equipmentTypes[item.type];
  return {
    attack: type.attack + (type.slot === "weapon" ? item.refine : 0),
    defense: type.defense + (type.slot === "armor" ? item.refine : 0),
  };
}

export function characterStats(equipped: DemoState["equipped"], equipment: DemoState["equipment"]) {
  let attack = 6;
  let defense = 2;
  for (const slot of slots) {
    const id = equipped[slot];
    if (!id) continue;
    const stats = itemStats(equipment[id]);
    attack += stats.attack;
    defense += stats.defense;
  }
  return { attack, defense };
}

type DemoState = {
  gold: number;
  potions: number;
  materials: Record<Material, number>;
  cards: Record<Card, number>;
  equipment: Record<EquipmentId, Equipment>;
  equipped: Record<Slot, EquipmentId | null>;
};

function initialState(): DemoState {
  return {
    gold: 60,
    potions: 3,
    materials: { ore: 8, tail: 6, stinger: 3 },
    cards: { mouse: 2, beetle: 1 },
    equipment: {
      "blade-a": { id: "blade-a", type: "blade", mark: "A", refine: 2, holes: ["mouse"] },
      "blade-b": { id: "blade-b", type: "blade", mark: "B", refine: 0, holes: [null] },
      "coat-a": { id: "coat-a", type: "coat", mark: "", refine: 0, holes: [null] },
    },
    equipped: { weapon: "blade-a", armor: null },
  };
}

type Outcome = { next: DemoState; message: string };
export type Offer = {
  action: string;
  detail: string;
  unavailable?: string;
  settle: (state: DemoState) => Outcome;
};

export function useTownDemo() {
  const [state, setState] = useState(initialState);
  const current = useRef(state);
  const [selectedId, select] = useState<EquipmentId>("blade-b");
  const [resetCount, setResetCount] = useState(0);
  const selected = state.equipment[selectedId];
  function update(next: DemoState) {
    current.current = next;
    setState(next);
  }
  function reset() {
    update(initialState());
    select("blade-b");
    setResetCount((count) => count + 1);
  }
  function equip(item: Equipment) {
    const currentState = current.current;
    const slot = equipmentSlot(item);
    update({ ...currentState, equipped: { ...currentState.equipped, [slot]: item.id } });
  }
  function settle(offer: Offer, expected: DemoState) {
    if (offer.unavailable || current.current !== expected) return "交易已取消，請重新選擇。";
    const outcome = offer.settle(expected);
    update(outcome.next);
    return outcome.message;
  }
  return { state, selected, selectedId, select, equip, settle, reset, resetCount };
}

export function buyOffer(state: DemoState): Offer {
  const price = 5;
  return {
    action: "買 1 瓶紅藥",
    detail: `支付 ${price} 金，獲得 1 瓶紅藥。`,
    unavailable: missingGold(state.gold, price),
    settle: (current) => ({
      next: { ...current, gold: current.gold - price, potions: current.potions + 1 },
      message: `已花 ${price} 金買到 1 瓶紅藥。`,
    }),
  };
}

export function sellOffer(state: DemoState, material: Material): Offer {
  const { name, price } = materials[material];
  return {
    action: `賣 1 個${name}`,
    detail: `交出 1 個${name}，獲得 ${price} 金。`,
    unavailable: state.materials[material] === 0 ? `背包沒有${name}。` : undefined,
    settle: (current) => ({
      next: {
        ...current,
        gold: current.gold + price,
        materials: { ...current.materials, [material]: current.materials[material] - 1 },
      },
      message: `已賣出 1 個${name}，獲得 ${price} 金。`,
    }),
  };
}

const refinements = [
  { ore: 1, price: 5, chance: 100 },
  { ore: 2, price: 10, chance: 80 },
  { ore: 3, price: 15, chance: 60 },
];

export function refineOffer(state: DemoState, item: Equipment): Offer | undefined {
  const recipe = refinements[item.refine];
  if (!recipe) return undefined;
  const { ore, price, chance } = recipe;
  return {
    action: `精煉 +${item.refine} → +${item.refine + 1}`,
    detail: `消耗 ${ore} 個礦石與 ${price} 金，成功率 ${chance}%。失敗仍會扣除費用，保留原精煉值與卡片。`,
    unavailable:
      missingGold(state.gold, price) ??
      (state.materials.ore < ore ? `還差 ${ore - state.materials.ore} 個礦石。` : undefined),
    settle: (current) => {
      const success = Math.random() * 100 < chance;
      return {
        next: {
          ...current,
          gold: current.gold - price,
          materials: { ...current.materials, ore: current.materials.ore - ore },
          equipment: success
            ? replaceItem(current, { ...item, refine: item.refine + 1 })
            : current.equipment,
        },
        message:
          `「${equipmentLabel(item)}」精煉${success ? `成功，已升到 +${item.refine + 1}` : `失敗，維持 +${item.refine}`}。` +
          `已扣 ${ore} 個礦石與 ${price} 金。`,
      };
    },
  };
}

export function cardOffer(state: DemoState, item: Equipment, hole: number, card: Card): Offer {
  const { name, effect } = cards[card];
  const removing = item.holes[hole] === card;
  const price = removing ? 10 : 0;
  return {
    action: removing ? `拔出${name}` : `插入${name}`,
    detail: removing
      ? `支付 ${price} 金，將${name}放回背包。`
      : `免費。使用背包內 1 張${name}，效果為${effect}。`,
    unavailable: removing
      ? missingGold(state.gold, price)
      : state.cards[card] === 0
        ? `背包沒有${name}。`
        : undefined,
    settle: (current) => ({
      next: {
        ...current,
        gold: current.gold - price,
        cards: { ...current.cards, [card]: current.cards[card] + (removing ? 1 : -1) },
        equipment: replaceItem(current, {
          ...item,
          holes: item.holes.map((inside, index) =>
            index === hole ? (removing ? null : card) : inside,
          ),
        }),
      },
      message: removing
        ? `已從「${equipmentLabel(item)}」拔出${name}並放回背包，扣除 ${price} 金。`
        : `已在「${equipmentLabel(item)}」插入${name}，${effect}。`,
    }),
  };
}

function missingGold(gold: number, price: number) {
  return gold < price ? `還差 ${price - gold} 金。` : undefined;
}

function replaceItem(state: DemoState, item: Equipment) {
  return { ...state.equipment, [item.id]: item };
}
