import { z } from "zod";
import { type Character, levelCurves } from "../domain/character";
import { materialCatalog } from "../domain/meadow";
import { redPotion } from "../domain/potion";
import {
  hasValidSavedExperience,
  restoreCharacter,
  saveCharacter,
  saveVersion,
} from "../domain/save-format";

const primaryKey = "fakero:save";
const backupKey = "fakero:save-backup";
const count = z.int().nonnegative();
const materialIds = materialCatalog.map(({ id }) => id);
const allowedMaterialKeys = new Set<string>(materialIds);
const materials = z
  .unknown()
  // Check the JSON keys before Zod's record parser can drop reserved keys.
  .refine(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      Object.keys(value).every((key) => allowedMaterialKeys.has(key)),
  )
  .pipe(z.partialRecord(z.enum(materialIds), count));
const saveSchema = z
  .object({
    schemaVersion: z.literal(saveVersion),
    baseLevel: z.int().min(1).max(levelCurves.base.maxLevel),
    baseExperience: count,
    jobLevel: z.int().min(1).max(levelCurves.job.maxLevel),
    jobExperience: count,
    money: count,
    materials,
    potions: count.max(redPotion.initialCount),
  })
  .refine(hasValidSavedExperience);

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
        const storage = getStorage();
        const previous = storage.getItem(primaryKey);
        if (previous !== null && readSave(previous)) {
          storage.setItem(backupKey, previous);
        }

        storage.setItem(primaryKey, JSON.stringify(saveCharacter(character)));
        return true;
      } catch {
        return false;
      }
    },
  };
}
