import { z } from "zod";
import { basicSkill, type Character, levelCurves, remainingSkillPoints } from "../domain/character";
import { refineLevels } from "../domain/inventory";
import {
  cardCatalog,
  cardFitsEquipment,
  consumableCatalog,
  type EquipmentSlot,
  equipmentCatalog,
  grassRatCard,
  materialCatalog,
} from "../domain/items";
import {
  type CharacterSaveV3,
  hasValidSavedExperience,
  remainingStatPoints,
  restoreCharacter,
  saveCharacter,
  saveVersion,
} from "../domain/save-format";

const primaryKey = "fakero:save";
const backupKey = "fakero:save-backup";
const generationKey = "fakero:character-generation";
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

function hasValidSavedEquipment({ inventory, equipped, nextEquipmentId }: CharacterSaveV3) {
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
          // v3 曾允許草鼠卡插武器。保留舊卡以便取出，效果仍依目前部位。
          !(kind.slot === "weapon" && cardId === grassRatCard.id) &&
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

const stat = z.int().min(1).max(99);

const saveSchema = z
  .strictObject({
    schemaVersion: z.literal(saveVersion),
    baseLevel: z.int().min(1).max(levelCurves.base.maxLevel),
    baseExperience: count,
    jobLevel: z.int().min(1).max(levelCurves.job.maxLevel),
    jobExperience: count,
    stats: z.strictObject({ str: stat, agi: stat, vit: stat, int: stat, dex: stat, luk: stat }),
    skills: z.strictObject({ basic: count.max(basicSkill.maxLevel) }).default({ basic: 0 }),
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
  .refine(hasValidSavedEquipment)
  .refine((save) => remainingStatPoints(save.baseLevel, save.stats) >= 0)
  .refine((save) => remainingSkillPoints(save.jobLevel, save.skills) >= 0);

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

/** v2 存檔偵測：JSON 有 schemaVersion: 2 就視為舊版存檔。 */
function isLegacySaveV2(raw: string | null): boolean {
  if (raw === null) return false;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && parsed.schemaVersion === 2;
  } catch {
    return false;
  }
}

const generationSchema = z.strictObject({
  current: count,
  pending: z.strictObject({ generation: count, primary: z.string() }).nullable(),
});

type Generation = z.infer<typeof generationSchema>;

function readGeneration(raw: string | null): Generation {
  try {
    const parsed = generationSchema.safeParse(raw === null ? null : JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    // A malformed generation marker cannot identify a replacement.
  }
  return { current: 0, pending: null };
}

function effectiveGeneration({ current, pending }: Generation, primary: string | null): number {
  return pending && pending.primary === primary ? pending.generation : current;
}

export type SaveLoadResult =
  | { status: "empty" }
  | { status: "loaded"; character: Character }
  | { status: "legacy-save" }
  | { status: "recovery"; backup: Character | null }
  | { status: "read-failed" };

export interface CharacterSave {
  load(): SaveLoadResult;
  write(character: Character): boolean;
  writeNewCharacter?(character: Character): boolean;
  generation?(): number | null;
}

export function createCharacterSave(
  getStorage: () => Pick<Storage, "getItem" | "setItem">,
): CharacterSave {
  function write(character: Character, reset: boolean): boolean {
    try {
      const next = saveCharacter(character);
      if (!saveSchema.safeParse(next).success) return false;
      const raw = JSON.stringify(next);
      const storage = getStorage();
      const previous = storage.getItem(primaryKey);
      const marker = readGeneration(storage.getItem(generationKey));
      const current = effectiveGeneration(marker, previous);
      if (reset) {
        const allocated = Math.max(current, marker.pending?.generation ?? 0);
        if (allocated === Number.MAX_SAFE_INTEGER) return false;
        // A pending generation may already have been used before the primary became unreadable.
        storage.setItem(
          generationKey,
          JSON.stringify({ current, pending: { generation: allocated + 1, primary: raw } }),
        );
      } else if (marker.pending) {
        // Settle the marker before the primary changes again, including after a failed reset.
        storage.setItem(generationKey, JSON.stringify({ current, pending: null }));
      }
      if (previous !== null && readSave(previous)) storage.setItem(backupKey, previous);
      storage.setItem(primaryKey, raw);
      return true;
    } catch {
      return false;
    }
  }

  return {
    load() {
      try {
        const storage = getStorage();
        const raw = storage.getItem(primaryKey);
        const primary = readSave(raw);
        if (primary) {
          return { status: "loaded", character: restoreCharacter(primary) };
        }
        // 偵測 v2 存檔：進入「舊版存檔」復原畫面，不寫遷移。
        if (isLegacySaveV2(raw)) {
          return { status: "legacy-save" };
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
    write: (character) => write(character, false),
    writeNewCharacter: (character) => write(character, true),
    generation() {
      try {
        const storage = getStorage();
        return effectiveGeneration(
          readGeneration(storage.getItem(generationKey)),
          storage.getItem(primaryKey),
        );
      } catch {
        return null;
      }
    },
  };
}
