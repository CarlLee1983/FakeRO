import { attackTypesFor } from "../domain/attack-pattern";
import type { AttackType } from "../domain/damage";
import { type HuntGround, huntGroundMonsters } from "../domain/hunting-ground";
import { huntingGrounds } from "../domain/hunting-grounds";
import type { Inventory } from "../domain/inventory";
import {
  cardCatalog,
  consumableCatalog,
  type DropItem,
  equipmentCatalog,
  equipmentShopCatalog,
  materialCatalog,
  startingEquipmentCatalog,
} from "../domain/items";
import type { Id, MonsterDefinition } from "../domain/meadow";
import { dropRateScale } from "../domain/monster-loot";
import { cardDetails } from "./card-details";

type ItemCategory = DropItem["category"];
export type CodexItemKey = `${ItemCategory}:${string}`;

export function codexItemKey<Category extends ItemCategory>(
  category: Category,
  id: Id<Category>,
): CodexItemKey {
  return `${category}:${id}`;
}

interface DropSource {
  readonly monsterId: Id<"monster">;
  readonly monsterName: string;
  readonly groundName: string;
  readonly chance: number;
}

interface CodexMonster {
  readonly id: Id<"monster">;
  readonly name: string;
  readonly level: MonsterDefinition["level"];
  readonly element: MonsterDefinition["element"];
  readonly elementLevel: MonsterDefinition["elementLevel"];
  readonly size: MonsterDefinition["size"];
  readonly temperament: MonsterDefinition["temperament"];
  readonly attackTypes: readonly AttackType[];
  readonly grounds: Pick<HuntGround, "id" | "name" | "recommendedLevel">[];
  readonly drops: readonly { key: CodexItemKey; name: string; chance: number }[];
}

function describeMonstersAndDrops() {
  const monsters = new Map<Id<"monster">, CodexMonster>();
  const sources = new Map<CodexItemKey, DropSource[]>();

  for (const ground of huntingGrounds) {
    for (const definition of huntGroundMonsters(ground)) {
      const { id, name } = definition;
      let monster = monsters.get(id);
      if (!monster) {
        const { level, element, elementLevel, size, temperament, attackPattern, drops } =
          definition;
        monster = {
          id,
          name,
          level,
          element,
          elementLevel,
          size,
          temperament,
          attackTypes: attackTypesFor(attackPattern),
          grounds: [],
          drops: drops.entries.map(({ item, chancePerTenThousand }) => ({
            key: codexItemKey(item.category, item.id),
            name: item.name,
            chance: chancePerTenThousand / dropRateScale,
          })),
        };
        monsters.set(id, monster);
      }
      monster.grounds.push({
        id: ground.id,
        name: ground.name,
        recommendedLevel: ground.recommendedLevel,
      });

      for (const { key, chance } of monster.drops) {
        const source = { monsterId: id, monsterName: name, groundName: ground.name, chance };
        const itemSources = sources.get(key);
        if (itemSources) itemSources.push(source);
        else sources.set(key, [source]);
      }
    }
  }
  return { monsters: [...monsters.values()], sources };
}

const { monsters, sources } = describeMonstersAndDrops();

const items = [
  ...materialCatalog.map(({ id, name }) => ({ category: "material" as const, id, name })),
  ...cardCatalog.map((definition) => ({
    category: "card" as const,
    id: definition.id,
    name: definition.name,
    card: cardDetails(definition),
  })),
  ...equipmentCatalog.map(({ id, name }) => ({ category: "equipment" as const, id, name })),
  ...consumableCatalog.map(({ id, name, initialCount, purchasePrice }) => ({
    category: "consumable" as const,
    id,
    name,
    initialCount,
    purchasePrice,
  })),
];

function ownsItem(inventory: Inventory, item: DropItem) {
  switch (item.category) {
    case "material":
      return (inventory.materials[item.id] ?? 0) > 0;
    case "consumable":
      return (inventory.consumables[item.id] ?? 0) > 0;
    case "card":
      return (
        (inventory.cards[item.id] ?? 0) > 0 ||
        inventory.equipment.some(({ sockets }) => sockets.includes(item.id))
      );
    case "equipment":
      return inventory.equipment.some(({ kindId }) => kindId === item.id);
  }
}

export function codexDetails(inventory: Inventory) {
  return {
    monsters,
    items: items.map((item) => {
      const key = codexItemKey(item.category, item.id);
      return {
        key,
        name: item.name,
        category: item.category,
        owned: ownsItem(inventory, item),
        card: item.category === "card" ? item.card : undefined,
        drops: sources.get(key) ?? [],
        soldInShop:
          item.category === "consumable"
            ? item.purchasePrice !== undefined
            : equipmentShopCatalog.some(({ id }) => id === item.id),
        starting:
          item.category === "consumable"
            ? item.initialCount > 0
            : startingEquipmentCatalog.some(({ id }) => id === item.id),
      };
    }),
  };
}
