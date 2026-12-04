import type { Id } from "./meadow";
import type { WeaponType } from "./stats";

export type EquipmentSlot = "weapon" | "armor";

export interface MaterialDefinition {
  readonly id: Id<"material">;
  readonly name: string;
  readonly purchasePrice: number;
}

export type WeaponElement = "neutral" | "water";

interface EquipmentBase {
  readonly id: Id<"equipment">;
  readonly name: string;
  readonly attack: number;
  readonly defense: number;
  readonly socketCount: number;
}

export type EquipmentDefinition = EquipmentBase &
  (
    | {
        readonly slot: "weapon";
        readonly weaponType: Exclude<WeaponType, "none">;
        readonly weaponLevel: 1 | 2 | 3 | 4;
        readonly element: WeaponElement;
      }
    | { readonly slot: "armor" }
  );

export interface CardDefinition {
  readonly id: Id<"card">;
  readonly name: string;
  readonly slot: EquipmentSlot;
  readonly scenario: string;
  readonly effect:
    | { readonly type: "vitality"; readonly vit: number; readonly maxHealth: number }
    | { readonly type: "medium-damage-reduction"; readonly percent: number }
    | { readonly type: "fire-damage"; readonly percent: number };
}

type DropCategory = "material" | "consumable" | "card" | "equipment";

export type DropItem = {
  [Category in DropCategory]: {
    readonly category: Category;
    readonly id: Id<Category>;
    readonly name: string;
  };
}[DropCategory];

export function isRareDrop(item: DropItem): boolean {
  return item.category === "card" || item.category === "equipment";
}

export function cardFitsEquipment(
  card: CardDefinition | undefined,
  equipment: EquipmentDefinition,
) {
  return card?.slot === equipment.slot;
}

export const ratTail = {
  id: "rat-tail" as Id<"material">,
  name: "鼠尾",
  purchasePrice: 16,
} as const;
export const beeStinger = {
  id: "bee-stinger" as Id<"material">,
  name: "蜂針",
  purchasePrice: 18,
} as const;
export const ore = { id: "ore" as Id<"material">, name: "礦石", purchasePrice: 20 } as const;
export const tideGuardScale = {
  id: "tide-guard-scale" as Id<"material">,
  name: "潮衛鱗",
  purchasePrice: 32,
} as const;
export const priestVestment = {
  id: "priest-vestment" as Id<"material">,
  name: "祭袍碎片",
  purchasePrice: 36,
} as const;
export const gatekeeperSeal = {
  id: "gatekeeper-seal" as Id<"material">,
  name: "潮門印",
  purchasePrice: 120,
} as const;
export const materialCatalog = [
  ratTail,
  beeStinger,
  ore,
  tideGuardScale,
  priestVestment,
  gatekeeperSeal,
] as const satisfies readonly MaterialDefinition[];

export const redPotion = {
  id: "red-potion" as Id<"consumable">,
  name: "紅藥",
  initialCount: 3,
  healing: 40,
  useIntervalMs: 100,
  purchasePrice: 50,
} as const;
export const consumableCatalog = [redPotion] as const;

export const oldBlade = {
  id: "old-blade" as Id<"equipment">,
  name: "舊刀",
  slot: "weapon",
  attack: 17,
  weaponType: "dagger",
  weaponLevel: 1,
  element: "neutral",
  defense: 0,
  socketCount: 0,
} as const satisfies EquipmentDefinition;

export const shortBlade = {
  id: "short-blade" as Id<"equipment">,
  name: "短刀",
  slot: "weapon",
  attack: 23,
  weaponType: "dagger",
  weaponLevel: 1,
  element: "neutral",
  defense: 0,
  socketCount: 0,
} as const satisfies EquipmentDefinition;

export const mineBlade = {
  id: "mine-blade" as Id<"equipment">,
  name: "礦刀",
  slot: "weapon",
  attack: 38,
  weaponType: "one-hand-sword",
  weaponLevel: 2,
  element: "neutral",
  defense: 0,
  socketCount: 1,
} as const satisfies EquipmentDefinition;

export const leatherArmor = {
  id: "leather-armor" as Id<"equipment">,
  name: "皮甲",
  slot: "armor",
  attack: 0,
  defense: 5,
  socketCount: 1,
} as const satisfies EquipmentDefinition;

export const tideBlade = {
  id: "tide-blade" as Id<"equipment">,
  name: "潮紋刀",
  slot: "weapon",
  attack: 55,
  weaponType: "one-hand-sword",
  weaponLevel: 3,
  element: "water",
  defense: 0,
  socketCount: 1,
} as const satisfies EquipmentDefinition;

export const equipmentCatalog = [oldBlade, shortBlade, mineBlade, leatherArmor, tideBlade] as const;

export const grassRatCard = {
  id: "grass-rat-card" as Id<"card">,
  name: "草鼠卡",
  slot: "armor",
  scenario: "提高生存能力",
  effect: { type: "vitality", vit: 1, maxHealth: 100 },
} as const satisfies CardDefinition;

export const oreBeetleCard = {
  id: "ore-beetle-card" as Id<"card">,
  name: "甲蟲卡",
  slot: "armor",
  scenario: "面對中型怪物時",
  effect: { type: "medium-damage-reduction", percent: 15 },
} as const satisfies CardDefinition;

export const tidePriestCard = {
  id: "tide-priest-card" as Id<"card">,
  name: "潮祭卡",
  slot: "weapon",
  scenario: "攻擊火屬性怪物時",
  effect: { type: "fire-damage", percent: 20 },
} as const satisfies CardDefinition;

export const cardCatalog = [grassRatCard, oreBeetleCard, tidePriestCard] as const;
