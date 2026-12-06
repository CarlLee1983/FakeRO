import { z } from "zod";
import { type Character, defaultCharacterAppearance } from "../domain/character";
import { type PlaytestExport, playtestGroundIds, playtestMonsterIds } from "../domain/playtest";

import { type CharacterSaveV4, saveCharacter } from "../domain/save-format";

export const playtestStorageKey = "fakero:playtest";
const count = z.int().nonnegative();
const milliseconds = z.int().nonnegative();

const playtestSchema = z
  .strictObject({
    version: z.literal(1),
    playTimeMs: milliseconds,
    baseLevel: z.int().positive(),
    jobLevel: z.int().positive(),
    firsts: z.strictObject({
      firstStatAllocation: milliseconds.nullable().default(null),
      firstBaseLevelUp: milliseconds.nullable(),
      firstJob10: milliseconds.nullable().default(null),
      firstSocketedEquipment: milliseconds.nullable(),
      firstRefine: milliseconds.nullable(),
      firstCard: milliseconds.nullable(),
    }),
    kills: z.strictObject(Object.fromEntries(playtestMonsterIds.map((id) => [id, count]))),
    groundPlayTimeMs: z.strictObject(
      Object.fromEntries(playtestGroundIds.map((id) => [id, milliseconds])),
    ),
    townVisits: count,
  })
  .refine(
    ({ firsts, groundPlayTimeMs, playTimeMs }) =>
      Object.values(firsts).every((time) => time === null || time <= playTimeMs) &&
      Object.values(groundPlayTimeMs).reduce((sum, time) => sum + time, 0) <= playTimeMs,
  );

export function parsePlaytestExport(value: unknown): PlaytestExport | null {
  const parsed = playtestSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export interface PlaytestIdentity {
  readonly generation: number;
  readonly character: Character;
}

export interface PlaytestCheckpoint {
  readonly identity: PlaytestIdentity;
  readonly record: PlaytestExport;
}

const checkpointSchema = z.strictObject({
  generation: count,
  characterKey: z.string(),
  record: playtestSchema,
});

const storageSchema = z.strictObject({
  confirmed: checkpointSchema.nullable(),
  pending: checkpointSchema.nullable(),
});

function savedCharacterKey(save: CharacterSaveV4): string {
  return JSON.stringify(save, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([left], [right]) => left.localeCompare(right)),
        )
      : value,
  );
}

export function getPlaytestCharacterKey(character: Character): string {
  return savedCharacterKey(saveCharacter(character));
}

const checkpointSkillsSchema = z.object({ skills: z.object({ basic: count }) });

function matchesCharacterKey(character: Character, characterKey: string): boolean {
  const save = saveCharacter(character);
  if (characterKey === savedCharacterKey(save)) return true;
  if (save.appearance !== defaultCharacterAppearance) return false;

  // Older checkpoints fingerprinted the save before character appearance was recorded.
  const { appearance: _appearance, ...legacy } = save;
  return characterKey === savedCharacterKey(legacy);
}

function matchesPendingCharacter(character: Character, characterKey: string): boolean {
  if (matchesCharacterKey(character, characterKey)) return true;
  if (character.skills.basic === 0) return false;

  // Ordinary mode can learn Basic without promoting the pending playtest record.
  // Every other saved field must still match to prove the character write succeeded.
  try {
    const parsed = checkpointSkillsSchema.safeParse(JSON.parse(characterKey));
    if (!parsed.success) return false;
    const { basic } = parsed.data.skills;
    return (
      basic < character.skills.basic &&
      matchesCharacterKey({ ...character, skills: { ...character.skills, basic } }, characterKey)
    );
  } catch {
    return false;
  }
}

function encodeCheckpoint({ identity, record }: PlaytestCheckpoint) {
  return {
    generation: identity.generation,
    characterKey: getPlaytestCharacterKey(identity.character),
    record,
  };
}

type PlaytestLoadResult =
  | { readonly status: "loaded"; readonly record: PlaytestExport }
  | { readonly status: "empty" | "read-failed" };

export interface PlaytestStorage {
  load(identity: PlaytestIdentity): PlaytestLoadResult;
  write(confirmed: PlaytestCheckpoint | null, pending?: PlaytestCheckpoint): boolean;
}

export function createPlaytestStorage(
  getStorage: () => Pick<Storage, "getItem" | "setItem">,
): PlaytestStorage {
  return {
    load(identity) {
      let raw: string | null;
      try {
        raw = getStorage().getItem(playtestStorageKey);
      } catch {
        return { status: "read-failed" };
      }
      if (raw === null) return { status: "empty" };
      try {
        const value: unknown = JSON.parse(raw);
        const parsed = storageSchema.safeParse(value);
        if (!parsed.success) {
          // The first preview saved a raw V1 export with the original character.
          const record = identity.generation === 0 ? parsePlaytestExport(value) : null;
          return record ? { status: "loaded", record } : { status: "empty" };
        }

        const { confirmed, pending } = parsed.data;
        if (
          pending?.generation === identity.generation &&
          matchesPendingCharacter(identity.character, pending.characterKey)
        ) {
          return { status: "loaded", record: pending.record };
        }
        // Ordinary mode may have advanced the same character since the last confirmed record.
        return confirmed?.generation === identity.generation
          ? { status: "loaded", record: confirmed.record }
          : { status: "empty" };
      } catch {
        return { status: "empty" };
      }
    },
    write(confirmed, pending) {
      try {
        const parsed = storageSchema.safeParse({
          confirmed: confirmed ? encodeCheckpoint(confirmed) : null,
          pending: pending ? encodeCheckpoint(pending) : null,
        });
        if (!parsed.success) return false;
        getStorage().setItem(playtestStorageKey, JSON.stringify(parsed.data));
        return true;
      } catch {
        return false;
      }
    },
  };
}
