import { z } from "zod";
import { type Character, levelCurves } from "../domain/character";
import { refineLevels } from "../domain/inventory";
import {
  cardCatalog,
  cardFitsEquipment,
  consumableCatalog,
  type EquipmentSlot,
  equipmentCatalog,
  materialCatalog,
} from "../domain/items";
import {
  type CharacterSaveV2,
  hasValidSavedExperience,
  restoreCharacter,
  saveCharacter,
  saveVersion,
} from "../domain/save-format";

const primaryKey = "fakero:save";
const backupKey = "fakero:save-backup";
const count = z.int().nonnegative();
const positiveCount = z.int().positive();
const equipmentId = positiveCount;
const equipmentKind = z.enum(equipmentCatalog.map(({ id }) => id));
const cardKind = z.enum(cardCatalog.map(({ id }) => id));

function stackCounts<KindId extends string>(catalog: readonly { id: KindId }[]) {
  const ids = catalog.map(({ id }) => id);
  const allowedKeys = new Set<string>(ids);
  return (
    z
      .unknown()
      // Check the JSON keys before Zod's record parser can drop reserved keys.
      .refine(
        (value) =>
          typeof value === "object" &&
          value !== null &&
          !Array.isArray(value) &&
          Object.keys(value).every((key) => allowedKeys.has(key)),
      )
      .pipe(z.partialRecord(z.enum(ids), positiveCount))
  );
}

const equipmentInstance = z.strictObject({
  id: equipmentId,
  kindId: equipmentKind,
  refine: z.literal(refineLevels),
  sockets: z.array(cardKind.nullable()),
});

function hasValidSavedEquipment({ inventory, equipped, nextEquipmentId }: CharacterSaveV2) {
  const slots = new Map<number, EquipmentSlot>();
  for (const item of inventory.equipment) {
    const kind = equipmentCatalog.find(({ id }) => id === item.kindId);
    if (
      !kind ||
      slots.has(item.id) ||
      item.id >= nextEquipmentId ||
      item.sockets.length !== kind.socketCount ||
      item.sockets.some(
        (cardId) =>
          cardId !== null &&
          !cardFitsEquipment(
            cardCatalog.find(({ id }) => id === cardId),
            kind,
          ),
      )
    ) {
      return false;
    }
    slots.set(item.id, kind.slot);
  }

  return (
    (equipped.weapon === null || slots.get(equipped.weapon) === "weapon") &&
    (equipped.armor === null || slots.get(equipped.armor) === "armor")
  );
}

const saveSchema = z
  .strictObject({
    schemaVersion: z.literal(saveVersion),
    baseLevel: z.int().min(1).max(levelCurves.base.maxLevel),
    baseExperience: count,
    jobLevel: z.int().min(1).max(levelCurves.job.maxLevel),
    jobExperience: count,
    money: count,
    inventory: z.strictObject({
      materials: stackCounts(materialCatalog),
      consumables: stackCounts(consumableCatalog),
      cards: stackCounts(cardCatalog),
      equipment: z.array(equipmentInstance),
    }),
    equipped: z.strictObject({ weapon: equipmentId.nullable(), armor: equipmentId.nullable() }),
    nextEquipmentId: equipmentId,
  })
  .refine(hasValidSavedExperience)
  .refine(hasValidSavedEquipment);

function readSave(raw: string | null) {
  if (raw === null) {
    return null;
  }
  try {
    const parsed = saveSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type SaveLoadResult =
  | { status: "empty" }
  | { status: "loaded"; character: Character }
  | { status: "recovery"; backup: Character | null }
  | { status: "read-failed" };

export interface CharacterSave {
  load(): SaveLoadResult;
  write(character: Character): boolean;
}

export function createCharacterSave(
  getStorage: () => Pick<Storage, "getItem" | "setItem">,
): CharacterSave {
  return {
    load() {
      try {
        const storage = getStorage();
        const raw = storage.getItem(primaryKey);
        const primary = readSave(raw);
        if (primary) {
          return { status: "loaded", character: restoreCharacter(primary) };
        }
        const rawBackup = storage.getItem(backupKey);
        if (raw === null && rawBackup === null) {
          return { status: "empty" };
        }
        const backup = readSave(rawBackup);
        return { status: "recovery", backup: backup && restoreCharacter(backup) };
      } catch {
        return { status: "read-failed" };
      }
    },
    write(character) {
      try {
        const next = saveCharacter(character);
        if (!saveSchema.safeParse(next).success) {
          return false;
        }
        const storage = getStorage();
        const previous = storage.getItem(primaryKey);
        if (previous !== null && readSave(previous)) {
          storage.setItem(backupKey, previous);
        }

        storage.setItem(primaryKey, JSON.stringify(next));
        return true;
      } catch {
        return false;
      }
    },
  };
}
