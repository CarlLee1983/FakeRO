import type { Character } from "../domain/character";
import type { EquipmentCatalogKey } from "../domain/items";
import {
  headAppearances,
  shieldAppearances,
  type WornAppearances,
  weaponAppearances,
} from "./paper-doll";

const equipmentAppearance: Partial<Record<string, WornAppearances | null>> = {
  "old-blade": { weapon: "dagger" },
  "short-blade": { weapon: "dagger" },
  "curved-dagger": { weapon: "dagger" },
  "straight-sword": { weapon: "one-hand-sword" },
  "mine-blade": { weapon: "one-hand-sword" },
  "mine-blade-s1": { weapon: "one-hand-sword" },
  "tide-blade": { weapon: "one-hand-sword" },
  "thick-back-greatsword": { weapon: "two-hand-sword" },
  "wide-greatsword": { weapon: "two-hand-sword" },
  "wooden-spear": { weapon: "spear" },
  "iron-spear": { weapon: "spear" },
  "hand-axe": { weapon: "axe" },
  "broad-axe": { weapon: "axe" },
  "wooden-hammer": { weapon: "mace" },
  "iron-hammer": { weapon: "mace" },
  "leather-cap": { head: "leather-cap" },
  "iron-helm": { head: "iron-helm" },
  "wooden-shield": { shield: "wooden-shield" },
  "iron-shield": { shield: "iron-shield" },
  "iron-shield-s1": { shield: "iron-shield" },
  "linen-clothes": null,
  "leather-armor": null,
  "leather-armor-s1": null,
  "iron-armor": null,
  "linen-mantle": null,
  "wool-mantle": null,
  "leather-boots": null,
  "iron-boots": null,
} satisfies Record<EquipmentCatalogKey, WornAppearances | null>;

export function huntAppearances(character: Character, swap: string | null = null): WornAppearances {
  if (swap === "none") return {};
  const weapon = weaponAppearances.find((appearance) => appearance === swap);
  const head = headAppearances.find((appearance) => appearance === swap);
  const shield = shieldAppearances.find((appearance) => appearance === swap);
  if (weapon || head || shield) return { weapon, head, shield };

  const appearanceAt = (position: keyof WornAppearances) => {
    const item = character.inventory.equipment.find(
      ({ id }) => id === character.equipped[position],
    );
    return item && equipmentAppearance[item.kindId];
  };
  return {
    weapon: appearanceAt("weapon")?.weapon,
    head: appearanceAt("head")?.head,
    shield: appearanceAt("shield")?.shield,
  };
}
