import { z } from "zod";
import {
  basicSkill,
  type Character,
  characterAppearances,
  levelCurves,
  validateEquipmentLoadout,
} from "../domain/character";
import {
  activeSkillIds,
  firstAidRequiredKills,
  hotbarPageCount,
  hotbarSlotsPerPage,
  ironGuardPrerequisiteLevel,
  ironGuardSkillIds,
  ironGuardSkillMax,
  ironGuardSkills,
  jobIds,
  spentJobSkillPoints,
  windmillTownId,
} from "../domain/character-progression";
import { type DownedCharacter, deathExperienceLoss } from "../domain/death";
import { firstAid } from "../domain/first-aid";
import { equipmentPositions, refineLevels } from "../domain/inventory";
import {
  cardCatalog,
  cardFitsEquipment,
  consumableCatalog,
  equipmentCatalog,
  materialCatalog,
} from "../domain/items";
import { isEligibleForIronGuardTrial } from "../domain/quests";
import {
  type CharacterSaveV4,
  hasValidSavedExperience,
  remainingStatPoints,
  restoreCharacter,
  saveCharacter,
  saveVersion,
} from "../domain/save-format";

const primaryKey = "fakero:save";
const backupKey = "fakero:save-backup";
const generationKey = "fakero:character-generation";
export const characterSaveStorageKeys = [primaryKey, backupKey, generationKey] as const;
const count = z.int().nonnegative();
const positiveCount = z.int().positive();
const equipmentId = positiveCount;
const equipmentKind = z.enum(equipmentCatalog.map(({ id }) => id));
const cardKind = z.enum(cardCatalog.map(({ id }) => id));

function countsById<KindId extends string>(ids: readonly KindId[], itemCount = positiveCount) {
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
      .pipe(z.partialRecord(z.enum(ids), itemCount))
  );
}

const equipmentInstance = z.strictObject({
  id: equipmentId,
  kindId: equipmentKind,
  refine: z.literal(refineLevels),
  sockets: z.array(cardKind.nullable()),
});

function hasValidSavedEquipment(save: CharacterSaveV4) {
  const { inventory, nextEquipmentId } = save;
  const instanceIds = new Set<number>();
  for (const item of inventory.equipment) {
    const kind = equipmentCatalog.find(({ id }) => id === item.kindId);
    if (
      !kind ||
      instanceIds.has(item.id) ||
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
    instanceIds.add(item.id);
  }

  return validateEquipmentLoadout(save);
}

const stat = z.int().min(1).max(99);
const questNotStarted = z.strictObject({ status: z.literal("not-started") });
const questCompleted = z.strictObject({ status: z.literal("completed") });
const hotbarEntry = z.union([
  z.strictObject({ type: z.literal("skill"), id: z.literal(activeSkillIds) }),
  z.strictObject({
    type: z.literal("consumable"),
    id: z.enum(consumableCatalog.map(({ id }) => id)),
  }),
  z.null(),
]);

function hasValidSavedProgression({
  job,
  jobLevel,
  skills,
  quests,
  hotbar,
  downed,
}: CharacterSaveV4) {
  const isIronGuard = job === "iron-guard";
  if (
    spentJobSkillPoints(job, skills) > jobLevel - 1 ||
    skills.firstAid !== (quests.firstAid.status === "completed") ||
    isIronGuard !== (quests.ironGuardTrial.status === "completed") ||
    (!isIronGuard && Object.keys(skills.ironGuard).length > 0) ||
    (isIronGuard && skills.basic !== basicSkill.maxLevel) ||
    (quests.ironGuardTrial.status === "in-progress" &&
      !isEligibleForIronGuardTrial({ job, jobLevel, skills })) ||
    (downed?.cause === "iron-guard-trial" &&
      (quests.ironGuardTrial.status !== "in-progress" ||
        downed.experienceLoss.base !== 0 ||
        downed.experienceLoss.job !== 0))
  ) {
    return false;
  }

  for (const [skill, prerequisite] of Object.entries(ironGuardSkills)) {
    if (
      skill in skills.ironGuard &&
      prerequisite &&
      (skills.ironGuard[prerequisite] ?? 0) < ironGuardPrerequisiteLevel
    ) {
      return false;
    }
  }

  return hotbar.pages.every((page) =>
    page.every((entry) => {
      if (entry?.type !== "skill") return true;
      return entry.id === firstAid.id ? skills.firstAid : entry.id in skills.ironGuard;
    }),
  );
}

function hasValidSavedDeath(save: CharacterSaveV4) {
  const { downed } = save;
  if (!downed) return true;
  if (downed.cause && save.quests.ironGuardTrial.status !== "in-progress") return false;

  const { experienceLoss, remainingSp } = downed;
  const beforeDeath = {
    ...save,
    baseExperience: save.baseExperience + experienceLoss.base,
    jobExperience: save.jobExperience + experienceLoss.job,
  };
  if (!hasValidSavedExperience(beforeDeath)) return false;

  const expected = deathExperienceLoss(beforeDeath);
  return (
    experienceLoss.base === expected.base &&
    experienceLoss.job === expected.job &&
    remainingSp <= restoreCharacter(save).maxSp
  );
}

const saveSchema = z
  .strictObject({
    schemaVersion: z.literal(saveVersion),
    appearance: z.enum(characterAppearances).optional(),
    baseLevel: z.int().min(1).max(levelCurves.base.maxLevel),
    baseExperience: count,
    job: z.enum(jobIds),
    jobLevel: positiveCount,
    jobExperience: count,
    stats: z.strictObject({ str: stat, agi: stat, vit: stat, int: stat, dex: stat, luk: stat }),
    skills: z.strictObject({
      basic: count.max(basicSkill.maxLevel),
      firstAid: z.boolean(),
      ironGuard: countsById(ironGuardSkillIds, positiveCount.max(ironGuardSkillMax)),
    }),
    quests: z.strictObject({
      firstAid: z.union([
        questNotStarted,
        questCompleted,
        z.strictObject({
          status: z.literal("in-progress"),
          step: z.literal("defeat-grass-rats"),
          kills: count.max(firstAidRequiredKills - 1),
        }),
        z.strictObject({ status: z.literal("in-progress"), step: z.literal("turn-in") }),
      ]),
      ironGuardTrial: z.union([
        questNotStarted,
        questCompleted,
        z.strictObject({ status: z.literal("in-progress"), step: z.literal("clear-trial") }),
      ]),
    }),
    savePoint: z.literal(windmillTownId),
    downed: z
      .strictObject({
        remainingSp: count,
        experienceLoss: z.strictObject({ base: count, job: count }),
        cause: z.literal("iron-guard-trial").optional(),
      })
      .optional(),
    hotbar: z.strictObject({
      page: count.max(hotbarPageCount - 1),
      pages: z.array(z.array(hotbarEntry).length(hotbarSlotsPerPage)).length(hotbarPageCount),
    }),
    money: count,
    inventory: z.strictObject({
      materials: countsById(materialCatalog.map(({ id }) => id)),
      consumables: countsById(consumableCatalog.map(({ id }) => id)),
      cards: countsById(cardCatalog.map(({ id }) => id)),
      equipment: z.array(equipmentInstance),
    }),
    equipped: z.record(z.enum(equipmentPositions), equipmentId.nullable()),
    nextEquipmentId: equipmentId,
  })
  .refine(hasValidSavedExperience)
  .refine(hasValidSavedEquipment)
  .refine((save) => remainingStatPoints(save.baseLevel, save.stats) >= 0)
  .refine(hasValidSavedProgression)
  .refine(hasValidSavedDeath);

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

/** v2 與 v3 存檔進入舊版存檔復原畫面。 */
function isLegacySave(raw: string | null): boolean {
  if (raw === null) return false;
  try {
    const parsed = JSON.parse(raw);
    return parsed?.schemaVersion === 2 || parsed?.schemaVersion === 3;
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

const backupRotationSchema = z.strictObject({
  rotation: z.literal(1),
  oldBackup: z.string(),
  oldPrimary: z.string(),
  nextPrimary: z.string(),
});

export function recoverableCharacterBackup(
  backup: string | null,
  primary: string | null,
): string | null {
  if (backup === null) return null;
  try {
    const rotation = backupRotationSchema.safeParse(JSON.parse(backup));
    if (rotation.success) {
      const { oldBackup, oldPrimary, nextPrimary } = rotation.data;
      return primary === nextPrimary ? oldPrimary : oldBackup;
    }
  } catch {
    // The normal save decoder classifies malformed backups.
  }
  return backup;
}

export type SaveLoadResult =
  | { status: "empty" }
  | { status: "loaded"; character: Character; downed?: DownedCharacter }
  | { status: "legacy-save" }
  | { status: "recovery"; backup: Character | null; downed?: DownedCharacter }
  | { status: "read-failed" };

export interface CharacterSave {
  load(): SaveLoadResult;
  write(character: Character, downed?: DownedCharacter | null): boolean;
  writeNewCharacter?(character: Character): boolean;
  generation?(): number | null;
}

export function createCharacterSave(
  getStorage: () => Pick<Storage, "getItem" | "setItem">,
): CharacterSave {
  function write(character: Character, reset: boolean, downed?: DownedCharacter | null): boolean {
    try {
      const next = saveCharacter(character, downed);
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
      if (previous === raw) {
        // An explicit save still rotates the backup. Its unchanged primary needs no journal.
        storage.setItem(primaryKey, raw);
        storage.setItem(backupKey, previous);
        return true;
      }
      if (previous !== null && readSave(previous)) {
        const oldBackup = recoverableCharacterBackup(storage.getItem(backupKey), previous);
        if (oldBackup !== null && oldBackup !== previous && readSave(oldBackup)) {
          // Keep both recovery points in one durable write before changing the primary.
          storage.setItem(
            backupKey,
            JSON.stringify({
              rotation: 1,
              oldBackup,
              oldPrimary: previous,
              nextPrimary: raw,
            }),
          );
          storage.setItem(primaryKey, raw);
          try {
            storage.setItem(backupKey, previous);
          } catch {
            // The primary is committed and the backup journal can still be read after reload.
          }
          return true;
        }
        storage.setItem(backupKey, previous);
      }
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
          return {
            status: "loaded",
            character: restoreCharacter(primary),
            ...(primary.downed ? { downed: primary.downed } : {}),
          };
        }
        const rawBackup = recoverableCharacterBackup(storage.getItem(backupKey), raw);
        if (raw === null && rawBackup === null) {
          return { status: "empty" };
        }
        const backup = readSave(rawBackup);
        if (backup) {
          return {
            status: "recovery",
            backup: restoreCharacter(backup),
            ...(backup.downed ? { downed: backup.downed } : {}),
          };
        }
        if (isLegacySave(raw) || (raw === null && isLegacySave(rawBackup))) {
          return { status: "legacy-save" };
        }
        return { status: "recovery", backup: null };
      } catch {
        return { status: "read-failed" };
      }
    },
    write: (character, downed) => write(character, false, downed),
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
