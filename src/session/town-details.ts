import { type Character, experienceRequired, levelCurves } from "../domain/character";
import { countPotion, equipmentStats, type StackCounts } from "../domain/inventory";
import { cardCatalog, consumableCatalog, equipmentCatalog, materialCatalog } from "../domain/items";
import { type Id, meadow } from "../domain/meadow";

export const meadowPreview = {
  name: meadow.name,
  monsters: meadow.monsters.map(({ name }) => name),
  materials: meadow.materials.map(({ name }) => name),
} as const;

function ownedStacks<Kind extends "material" | "consumable" | "card">(
  catalog: readonly { id: Id<Kind>; name: string }[],
  counts: StackCounts<Kind>,
) {
  return catalog.flatMap(({ id, name }) => {
    const count = counts[id];
    return count ? [{ id, name, count }] : [];
  });
}

function workbenchDetails({ inventory, equipped }: Character) {
  return {
    equipped,
    equipment: inventory.equipment.flatMap((item) => {
      const kind = equipmentCatalog.find(({ id }) => id === item.kindId);
      if (!kind) return [];
      return [
        {
          id: item.id,
          name: kind.name,
          slot: kind.slot,
          refine: item.refine,
          ...equipmentStats(item, kind),
          worn: equipped[kind.slot] === item.id,
          sockets: item.sockets.map(
            (cardId) => cardCatalog.find(({ id }) => id === cardId) ?? null,
          ),
        },
      ];
    }),
    materials: ownedStacks(materialCatalog, inventory.materials),
    consumables: ownedStacks(consumableCatalog, inventory.consumables),
    cards: ownedStacks(cardCatalog, inventory.cards),
  };
}

export function townDetails(character: Character) {
  return {
    base: {
      level: character.baseLevel,
      amount: character.baseExperience,
      required: experienceRequired(levelCurves.base, character.baseLevel),
    },
    job: {
      level: character.jobLevel,
      amount: character.jobExperience,
      required: experienceRequired(levelCurves.job, character.jobLevel),
    },
    maxHealth: character.maxHealth,
    attack: character.attack,
    defense: character.defense,
    money: character.money,
    potions: countPotion(character.inventory),
    workbench: workbenchDetails(character),
    materials: materialCatalog.map(({ id, name }) => ({
      id,
      name,
      count: character.inventory.materials[id] ?? 0,
    })),
  };
}

export type TownDetails = ReturnType<typeof townDetails>;
