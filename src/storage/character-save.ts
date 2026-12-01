import { z } from "zod";
import {
  type Character,
  characterRules,
  characterStatsAt,
  experienceRequired,
} from "../domain/character";
import { beeStinger, ratTail } from "../domain/meadow";

const primaryKey = "fakero:save";
const backupKey = "fakero:save-backup";
const count = z.int().nonnegative();
const saveSchema = z
  .object({
    schemaVersion: z.literal(1),
    baseLevel: z.int().min(1).max(characterRules.base.maxLevel),
    baseExperience: count,
    jobLevel: z.int().min(1).max(characterRules.job.maxLevel),
    jobExperience: count,
    money: count,
    materials: z.strictObject({
      [ratTail.id]: count.optional(),
      [beeStinger.id]: count.optional(),
    }),
    potions: count,
  })
  .refine(
    (save) =>
      save.baseExperience < (experienceRequired("base", save.baseLevel) || 1) &&
      save.jobExperience < (experienceRequired("job", save.jobLevel) || 1),
  );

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

function toCharacter(save: z.infer<typeof saveSchema>): Character {
  const { schemaVersion: _, ...progress } = save;
  return { ...progress, ...characterStatsAt(progress.baseLevel) };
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
          return { status: "loaded", character: toCharacter(primary) };
        }
        const rawBackup = storage.getItem(backupKey);
        if (raw === null && rawBackup === null) {
          return { status: "empty" };
        }
        const backup = readSave(rawBackup);
        return { status: "recovery", backup: backup && toCharacter(backup) };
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

        const { maxHealth: _, attack: _attack, defense: _defense, ...progress } = character;
        storage.setItem(primaryKey, JSON.stringify({ schemaVersion: 1, ...progress }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
