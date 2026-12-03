import type { Character } from "../domain/character";
import { equipmentCatalog } from "../domain/items";
import type { WornAppearances } from "./paper-doll";

export const oneHandSword = "one-hand-sword" as const;

export type WeaponAppearance = typeof oneHandSword;

/** 裝備種類 ID → 外觀。沒有外觀的部位是 none。漏掉目錄裡的任何一種，下面的名稱表就編譯失敗。 */
export const equipmentAppearance = {
  "old-blade": oneHandSword,
  "short-blade": oneHandSword,
  "mine-blade": oneHandSword,
  "tide-blade": oneHandSword,
  "leather-armor": "none",
} as const;

type CatalogName = (typeof equipmentCatalog)[number]["name"];

const appearanceByName = {
  舊刀: equipmentAppearance["old-blade"],
  短刀: equipmentAppearance["short-blade"],
  礦刀: equipmentAppearance["mine-blade"],
  潮紋刀: equipmentAppearance["tide-blade"],
  皮甲: equipmentAppearance["leather-armor"],
} as const satisfies Record<CatalogName, WeaponAppearance | "none">;

export function huntAppearances(character: Character, swap: string | null): WornAppearances {
  if (swap === "none") return {};
  if (swap === oneHandSword) return { weapon: oneHandSword };
  const equippedId = character.equipped.weapon;
  const item = character.inventory.equipment.find(({ id }) => id === equippedId);
  const kind = equipmentCatalog.find(({ id }) => id === item?.kindId);
  if (!kind) return {};
  const appearance = appearanceByName[kind.name];
  return appearance === "none" ? {} : { weapon: appearance };
}
