import type { JobId } from "./character-progression";
import type { Id } from "./meadow";
import type { WeaponType } from "./stats";

export type EquipmentSlot =
  | "weapon"
  | "head"
  | "armor"
  | "shield"
  | "garment"
  | "shoes"
  | "accessory";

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
  readonly requiredBaseLevel: number;
  readonly allowedJobs: readonly JobId[];
  readonly purchasePrice: number;
  readonly weight: number;
  readonly bonuses?: {
    readonly agi?: number;
    readonly vit?: number;
    readonly flee?: number;
    readonly maxHealth?: number;
  };
}

export type EquipmentDefinition = EquipmentBase &
  (
    | {
        readonly slot: "weapon";
        readonly weaponType: Exclude<WeaponType, "none">;
        readonly weaponLevel: 1 | 2 | 3 | 4;
        readonly element: WeaponElement;
      }
    | { readonly slot: Exclude<EquipmentSlot, "weapon"> }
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

type WeaponDefinition = Extract<EquipmentDefinition, { slot: "weapon" }>;
type ArmorDefinition = Exclude<EquipmentDefinition, { slot: "weapon" }>;
type EquipmentId<Key extends string> = Key & Id<"equipment">;
type EquipmentKey<KindId> = KindId extends EquipmentId<infer Key> ? Key : never;

const allJobs = ["novice", "iron-guard"] as const;
const ironGuardOnly = ["iron-guard"] as const;

function weapon<Key extends string>(
  id: Key,
  definition: Omit<WeaponDefinition, "id" | "slot" | "defense" | "socketCount" | "element">,
): WeaponDefinition & { readonly id: EquipmentId<Key> } {
  return {
    ...definition,
    id: id as EquipmentId<Key>,
    slot: "weapon",
    defense: 0,
    socketCount: 0,
    element: "neutral",
  };
}

function armor<Key extends string>(
  id: Key,
  definition: Omit<ArmorDefinition, "id" | "attack" | "socketCount" | "allowedJobs">,
): ArmorDefinition & { readonly id: EquipmentId<Key> } {
  return {
    ...definition,
    id: id as EquipmentId<Key>,
    attack: 0,
    socketCount: 0,
    allowedJobs: allJobs,
  };
}

function oneSocket<Key extends string>(
  definition: EquipmentDefinition & { readonly id: EquipmentId<Key> },
): EquipmentDefinition & { readonly id: EquipmentId<`${Key}-s1`> } {
  return {
    ...definition,
    id: `${definition.id}-s1` as EquipmentId<`${Key}-s1`>,
    name: `${definition.name}［1］`,
    socketCount: 1,
    purchasePrice: definition.purchasePrice * 1.5,
  };
}

export const shortBlade = weapon("short-blade", {
  name: "短刀",
  weaponType: "dagger",
  weaponLevel: 1,
  attack: 34,
  requiredBaseLevel: 1,
  allowedJobs: allJobs,
  purchasePrice: 80,
  weight: 40,
});
export const oldBlade = {
  ...shortBlade,
  id: "old-blade" as EquipmentId<"old-blade">,
  name: "舊刀",
};
export const curvedDagger = weapon("curved-dagger", {
  name: "彎匕",
  weaponType: "dagger",
  weaponLevel: 2,
  attack: 68,
  requiredBaseLevel: 12,
  allowedJobs: allJobs,
  purchasePrice: 960,
  weight: 50,
});
export const straightSword = weapon("straight-sword", {
  name: "直劍",
  weaponType: "one-hand-sword",
  weaponLevel: 1,
  attack: 43,
  requiredBaseLevel: 2,
  allowedJobs: allJobs,
  purchasePrice: 100,
  weight: 80,
});
export const mineBlade = weapon("mine-blade", {
  name: "礦刀",
  weaponType: "one-hand-sword",
  weaponLevel: 2,
  attack: 85,
  requiredBaseLevel: 14,
  allowedJobs: allJobs,
  purchasePrice: 1200,
  weight: 100,
});
export const thickBackGreatsword = weapon("thick-back-greatsword", {
  name: "厚背大劍",
  weaponType: "two-hand-sword",
  weaponLevel: 1,
  attack: 56,
  requiredBaseLevel: 4,
  allowedJobs: ironGuardOnly,
  purchasePrice: 130,
  weight: 150,
});
export const wideGreatsword = weapon("wide-greatsword", {
  name: "寬刃大劍",
  weaponType: "two-hand-sword",
  weaponLevel: 2,
  attack: 111,
  requiredBaseLevel: 18,
  allowedJobs: ironGuardOnly,
  purchasePrice: 1560,
  weight: 190,
});
export const woodenSpear = weapon("wooden-spear", {
  name: "木槍",
  weaponType: "spear",
  weaponLevel: 1,
  attack: 56,
  requiredBaseLevel: 3,
  allowedJobs: ironGuardOnly,
  purchasePrice: 130,
  weight: 100,
});
export const ironSpear = weapon("iron-spear", {
  name: "鐵槍",
  weaponType: "spear",
  weaponLevel: 2,
  attack: 111,
  requiredBaseLevel: 16,
  allowedJobs: ironGuardOnly,
  purchasePrice: 1560,
  weight: 130,
});
export const handAxe = weapon("hand-axe", {
  name: "手斧",
  weaponType: "axe",
  weaponLevel: 1,
  attack: 56,
  requiredBaseLevel: 3,
  allowedJobs: ironGuardOnly,
  purchasePrice: 130,
  weight: 120,
});
export const broadAxe = weapon("broad-axe", {
  name: "闊斧",
  weaponType: "axe",
  weaponLevel: 2,
  attack: 111,
  requiredBaseLevel: 16,
  allowedJobs: ironGuardOnly,
  purchasePrice: 1560,
  weight: 150,
});
export const woodenHammer = weapon("wooden-hammer", {
  name: "木錘",
  weaponType: "mace",
  weaponLevel: 1,
  attack: 43,
  requiredBaseLevel: 2,
  allowedJobs: ironGuardOnly,
  purchasePrice: 100,
  weight: 100,
});
export const ironHammer = weapon("iron-hammer", {
  name: "鐵錘",
  weaponType: "mace",
  weaponLevel: 2,
  attack: 85,
  requiredBaseLevel: 14,
  allowedJobs: ironGuardOnly,
  purchasePrice: 1200,
  weight: 130,
});

export const linenClothes = armor("linen-clothes", {
  name: "麻衣",
  slot: "armor",
  defense: 2,
  requiredBaseLevel: 1,
  purchasePrice: 20,
  weight: 100,
});
export const leatherCap = armor("leather-cap", {
  name: "皮帽",
  slot: "head",
  defense: 1,
  requiredBaseLevel: 1,
  purchasePrice: 80,
  weight: 40,
});
export const leatherArmor = armor("leather-armor", {
  name: "皮甲",
  slot: "armor",
  defense: 3,
  requiredBaseLevel: 2,
  purchasePrice: 200,
  weight: 200,
});
export const woodenShield = armor("wooden-shield", {
  name: "木盾",
  slot: "shield",
  defense: 2,
  requiredBaseLevel: 5,
  purchasePrice: 150,
  weight: 100,
});
export const linenMantle = armor("linen-mantle", {
  name: "麻披肩",
  slot: "garment",
  defense: 2,
  requiredBaseLevel: 4,
  purchasePrice: 180,
  weight: 50,
  bonuses: { flee: 5 },
});
export const leatherBoots = armor("leather-boots", {
  name: "皮靴",
  slot: "shoes",
  defense: 2,
  requiredBaseLevel: 1,
  purchasePrice: 150,
  weight: 100,
  bonuses: { agi: 1 },
});
export const ironHelm = armor("iron-helm", {
  name: "鐵盔",
  slot: "head",
  defense: 3,
  requiredBaseLevel: 11,
  purchasePrice: 960,
  weight: 60,
  bonuses: { vit: 1 },
});
export const ironArmor = armor("iron-armor", {
  name: "鐵甲",
  slot: "armor",
  defense: 6,
  requiredBaseLevel: 13,
  purchasePrice: 2400,
  weight: 300,
  bonuses: { maxHealth: 100 },
});
export const ironShield = armor("iron-shield", {
  name: "鐵盾",
  slot: "shield",
  defense: 4,
  requiredBaseLevel: 16,
  purchasePrice: 1200,
  weight: 150,
});
export const woolMantle = armor("wool-mantle", {
  name: "毛披肩",
  slot: "garment",
  defense: 4,
  requiredBaseLevel: 15,
  purchasePrice: 960,
  weight: 80,
});
export const ironBoots = armor("iron-boots", {
  name: "鐵靴",
  slot: "shoes",
  defense: 3,
  requiredBaseLevel: 12,
  purchasePrice: 800,
  weight: 150,
});

export const mineBladeS1 = oneSocket(mineBlade);
export const leatherArmorS1 = oneSocket(leatherArmor);
export const ironShieldS1 = oneSocket(ironShield);

export const tideBlade = {
  id: "tide-blade" as EquipmentId<"tide-blade">,
  name: "潮紋刀",
  slot: "weapon",
  attack: 55,
  weaponType: "one-hand-sword",
  weaponLevel: 3,
  element: "water",
  defense: 0,
  socketCount: 1,
  requiredBaseLevel: 1,
  allowedJobs: allJobs,
  // 現有掉落物，交易價格與重量留待第三條帶定稿。
  purchasePrice: 0,
  weight: 0,
} as const satisfies EquipmentDefinition;

export const startingEquipmentCatalog = [oldBlade, linenClothes] as const;

export const equipmentShopCatalog = [
  shortBlade,
  curvedDagger,
  straightSword,
  mineBlade,
  thickBackGreatsword,
  wideGreatsword,
  woodenSpear,
  ironSpear,
  handAxe,
  broadAxe,
  woodenHammer,
  ironHammer,
  leatherCap,
  leatherArmor,
  woodenShield,
  linenMantle,
  leatherBoots,
  ironHelm,
  ironArmor,
  ironShield,
  woolMantle,
  ironBoots,
] as const satisfies readonly EquipmentDefinition[];

const equipmentKinds = [
  ...startingEquipmentCatalog,
  ...equipmentShopCatalog,
  mineBladeS1,
  leatherArmorS1,
  ironShieldS1,
  tideBlade,
] as const satisfies readonly EquipmentDefinition[];

export const equipmentCatalog: readonly EquipmentDefinition[] = equipmentKinds;
export type EquipmentCatalogKey = EquipmentKey<(typeof equipmentKinds)[number]["id"]>;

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
  slot: "shield",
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
