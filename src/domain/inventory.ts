import { type EquipmentDefinition, type EquipmentSlot, redPotion } from "./items";
import type { Id } from "./meadow";

export type EquipmentInstanceId = number;

export const refineLevels = [0, 1, 2, 3] as const;
export type RefineLevel = (typeof refineLevels)[number];

export interface EquipmentInstance {
  readonly id: EquipmentInstanceId;
  readonly kindId: Id<"equipment">;
  readonly refine: RefineLevel;
  readonly sockets: readonly (Id<"card"> | null)[];
}

export const equipmentPositions = [
  "weapon",
  "head",
  "armor",
  "shield",
  "garment",
  "shoes",
  "accessory1",
  "accessory2",
] as const;

export type EquipmentPosition = (typeof equipmentPositions)[number];
export type Equipped = Readonly<Record<EquipmentPosition, EquipmentInstanceId | null>>;

export const emptyEquipped: Equipped = {
  weapon: null,
  head: null,
  armor: null,
  shield: null,
  garment: null,
  shoes: null,
  accessory1: null,
  accessory2: null,
};

export function equipmentSlotKind(position: EquipmentPosition): EquipmentSlot {
  return position === "accessory1" || position === "accessory2" ? "accessory" : position;
}

type StackKind = "material" | "consumable" | "card";
export type StackCounts<Kind extends StackKind> = Readonly<Partial<Record<Id<Kind>, number>>>;

export interface Inventory {
  readonly materials: StackCounts<"material">;
  readonly consumables: StackCounts<"consumable">;
  readonly cards: StackCounts<"card">;
  readonly equipment: readonly EquipmentInstance[];
}

export function createEquipment(
  id: EquipmentInstanceId,
  kind: EquipmentDefinition,
): EquipmentInstance {
  return {
    id,
    kindId: kind.id,
    refine: 0,
    sockets: Array.from({ length: kind.socketCount }, () => null),
  };
}

export function equipmentStats(item: EquipmentInstance, kind: EquipmentDefinition) {
  return {
    attack: kind.attack + (kind.slot === "weapon" ? item.refine : 0),
    defense: kind.defense + (kind.slot === "weapon" ? 0 : item.refine),
  };
}

export function changeStackCount<Kind extends StackKind>(
  counts: StackCounts<Kind>,
  id: Id<Kind>,
  change: number,
): StackCounts<Kind> {
  const current = counts[id] ?? 0;
  const next = current + change;
  if (next === current || next < 0 || !Number.isSafeInteger(next)) {
    return counts;
  }
  const updated = { ...counts };
  if (next === 0) {
    delete updated[id];
  } else {
    updated[id] = next;
  }
  return updated;
}

export function countPotion(inventory: Inventory): number {
  return inventory.consumables[redPotion.id] ?? 0;
}
