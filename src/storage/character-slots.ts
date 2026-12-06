import { z } from "zod";
import type { Character } from "../domain/character";
import { characterNameKey, normalizeCharacterName } from "../domain/character-name";
import type { DownedCharacter } from "../domain/death";
import {
  type CharacterSave,
  characterSaveStorageKeys,
  createCharacterSave,
  recoverableCharacterBackup,
  type SaveLoadResult,
} from "./character-save";
import { createPlaytestStorage, type PlaytestStorage, playtestStorageKey } from "./playtest-record";

const slotNumbers = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type CharacterSlotNumber = (typeof slotNumbers)[number];

export interface CharacterIdentity {
  readonly slot: CharacterSlotNumber;
  readonly id: string;
}

interface SlotCharacter extends CharacterIdentity {
  readonly name: string;
}

type Slot =
  | ({ status: "occupied" } & SlotCharacter)
  | ({ status: "delete-pending" } & SlotCharacter)
  | { slot: CharacterSlotNumber; status: "empty" | "read-failed" };

type CreateResult =
  | { status: "created"; character: SlotCharacter }
  | {
      status:
        | "occupied"
        | "legacy-pending"
        | "cleanup-pending"
        | "invalid-name"
        | "duplicate-name"
        | "write-failed"
        | "busy";
    };

type MutationResult<Success extends "deleted" | "renamed"> = {
  status: Success | "missing" | "write-failed" | "busy";
};

type RenameResult = MutationResult<"renamed"> | { status: "invalid-name" | "duplicate-name" };

type LegacyChangeFailure = { status: "changed" | "write-failed" | "busy" };
type LegacyMigration =
  | { status: "migrated"; character: SlotCharacter }
  | { status: "invalid-name" | "duplicate-name" }
  | LegacyChangeFailure;
export interface LegacyReplacement {
  readonly fingerprint: readonly (string | null)[];
}
type LegacyDiscard =
  | { status: "discard-staged"; replacement: LegacyReplacement }
  | LegacyChangeFailure;
type DeleteResult = MutationResult<"deleted"> | { status: "name-changed" | "cleanup-pending" };

export interface CharacterAccess {
  readonly save: CharacterSave;
  readonly playtest: PlaytestStorage;
}

type CharacterAccessResult<Value> =
  | { status: "opened"; value: Value }
  | { status: "missing" | "read-failed" | "busy" };

const legacySlot = 1;
const slotStoragePrefix = "fakero:slot:";
const lastPlayedKey = "fakero:last-played";
const progressKeys = [...characterSaveStorageKeys, playtestStorageKey];
const legacyHandledField = z.literal(true).optional();
const occupiedSlot = z.strictObject({
  status: z.literal("occupied"),
  id: z.uuid(),
  name: z.string(),
  legacyHandled: legacyHandledField,
  // Previous preview builds recorded source fingerprints. They do not authorize archive removal.
  legacyArchive: z.array(z.string().nullable()).length(progressKeys.length).optional(),
});
const vacantSlot = z.strictObject({
  status: z.literal("vacant"),
  id: z.uuid(),
  legacyHandled: legacyHandledField,
});
const handledSlot = z.strictObject({ status: z.literal("empty"), legacyHandled: z.literal(true) });
const deletingSlot = occupiedSlot.extend({ status: z.literal("deleting") });
const slotSchema = z.discriminatedUnion("status", [
  occupiedSlot,
  vacantSlot,
  handledSlot,
  deletingSlot,
]);

type SlotStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type WithLock = <Result>(
  key: string,
  run: () => Result | Promise<Result>,
) => Promise<Result | null>;

const withBrowserLock: WithLock = async (key, run) =>
  navigator.locks.request(key, { ifAvailable: true }, (lock) => (lock ? run() : null));

function slotKey(slot: CharacterSlotNumber): string {
  return `${slotStoragePrefix}${slot}`;
}

function parseSlot(raw: string | null) {
  return raw === null ? null : slotSchema.parse(JSON.parse(raw));
}

function readSlot(storage: SlotStorage, slot: CharacterSlotNumber) {
  return parseSlot(storage.getItem(slotKey(slot)));
}

function isNameTaken(storage: SlotStorage, slot: CharacterSlotNumber, name: string): boolean {
  const foldedName = characterNameKey(name);
  return slotNumbers.some((otherSlot) => {
    if (otherSlot === slot) return false;
    const raw = storage.getItem(slotKey(otherSlot));
    try {
      const character = parseSlot(raw);
      return character?.status === "occupied" && characterNameKey(character.name) === foldedName;
    } catch {
      return false;
    }
  });
}

function writeOccupiedSlot(
  storage: SlotStorage,
  { slot, id, name }: SlotCharacter,
  legacyHandled?: true,
): void {
  const entry = occupiedSlot.parse({ status: "occupied", id, name, legacyHandled });
  storage.setItem(slotKey(slot), JSON.stringify(entry));
}

function scopedStorage(storage: SlotStorage, { slot, id }: CharacterIdentity) {
  const prefix = `${slotKey(slot)}:${id}:`;
  return {
    getItem: (key: string) => storage.getItem(prefix + key),
    setItem: (key: string, value: string) => storage.setItem(prefix + key, value),
    removeItem: (key: string) => storage.removeItem(prefix + key),
  };
}

function markLegacyHandled(storage: SlotStorage): void {
  storage.setItem(slotKey(legacySlot), JSON.stringify({ status: "empty", legacyHandled: true }));
}

function inspectLegacyProgress(storage: SlotStorage) {
  const progress = new Map<string, string | null>(
    progressKeys.map((key) => [key, storage.getItem(key)]),
  );
  const load = createCharacterSave(() => ({
    getItem: (key) => progress.get(key) ?? null,
    setItem: (key, value) => progress.set(key, value),
  })).load();
  return { progress, load };
}

async function fingerprintLegacy(progress: Map<string, string | null>): Promise<(string | null)[]> {
  const encoder = new TextEncoder();
  return Promise.all(
    progressKeys.map(async (key) => {
      const raw = progress.get(key);
      if (raw == null) return null;
      const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(raw));
      return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join(
        "",
      );
    }),
  );
}

function clearVacantSlot(
  storage: SlotStorage,
  identity: CharacterIdentity,
  legacyHandled?: true,
): void {
  const scoped = scopedStorage(storage, identity);
  for (const key of progressKeys) scoped.removeItem(key);
  if (legacyHandled) markLegacyHandled(storage);
  else storage.removeItem(slotKey(identity.slot));
}

function loadOccupiedSave(save: CharacterSave): SaveLoadResult {
  const result = save.load();
  return result.status === "empty" ? { status: "recovery", backup: null } : result;
}

function stageCharacter(
  storage: SlotStorage,
  character: SlotCharacter,
  writeProgress: (destination: SlotStorage) => boolean,
  legacyHandledBefore?: true,
  legacyHandledAfter = legacyHandledBefore,
): boolean {
  const { slot, id } = character;
  // An interrupted write leaves a vacant entry so the next attempt can reclaim it.
  storage.setItem(
    slotKey(slot),
    JSON.stringify({ status: "vacant", id, legacyHandled: legacyHandledBefore }),
  );
  let published = false;
  try {
    if (!writeProgress(scopedStorage(storage, character))) return false;
    writeOccupiedSlot(storage, character, legacyHandledAfter);
    published = true;
    return true;
  } finally {
    if (!published) clearVacantSlot(storage, character, legacyHandledBefore);
  }
}

export function createCharacterSlots(getStorage: () => SlotStorage, withLock = withBrowserLock) {
  // Acquire the name lock after the slot lock so game sessions in other slots can stay open.
  function withNameLock<Result>(run: () => Result | Promise<Result>): Promise<Result | null> {
    return withLock("fakero:roster:names", run);
  }

  return {
    subscribe(listener: () => void): () => void {
      const handleStorageChange = ({ key }: StorageEvent) => {
        if (
          key === null ||
          key.startsWith(slotStoragePrefix) ||
          characterSaveStorageKeys.some((saveKey) => key === saveKey)
        ) {
          listener();
        }
      };
      window.addEventListener("storage", handleStorageChange);
      return () => window.removeEventListener("storage", handleStorageChange);
    },

    inspectLegacySave(): SaveLoadResult {
      try {
        const storage = getStorage();
        const legacy = createCharacterSave(() => storage);
        const raw = storage.getItem(slotKey(legacySlot));
        try {
          const first = parseSlot(raw);
          if (
            first?.legacyHandled ||
            first?.status === "occupied" ||
            first?.status === "deleting"
          ) {
            return { status: "empty" };
          }
        } catch {
          // The roster already reports this slot as unreadable. Other slots remain usable.
          return { status: "empty" };
        }
        return legacy.load();
      } catch {
        return { status: "read-failed" };
      }
    },

    async migrateLegacy(input: string, source: "primary" | "backup"): Promise<LegacyMigration> {
      const name = input === "" ? "" : normalizeCharacterName(input);
      if (name === null) return { status: "invalid-name" };
      try {
        const result = await withLock<LegacyMigration | null>(slotKey(legacySlot), () => {
          const storage = getStorage();
          const first = readSlot(storage, legacySlot);
          if (
            first?.legacyHandled ||
            first?.status === "occupied" ||
            first?.status === "deleting"
          ) {
            return { status: "changed" };
          }

          const [primaryKey, backupKey] = characterSaveStorageKeys;
          const { progress, load: legacy } = inspectLegacyProgress(storage);
          if (
            source === "primary"
              ? legacy.status !== "loaded"
              : legacy.status !== "recovery" || !legacy.backup
          )
            return { status: "changed" };

          return withNameLock<LegacyMigration>(() => {
            if (isNameTaken(storage, legacySlot, name)) return { status: "duplicate-name" };
            if (source === "backup") {
              const backup = recoverableCharacterBackup(
                progress.get(backupKey) ?? null,
                progress.get(primaryKey) ?? null,
              );
              progress.set(primaryKey, backup);
            }
            if (first?.status === "vacant")
              clearVacantSlot(storage, { slot: legacySlot, id: first.id });
            const character: SlotCharacter = { slot: legacySlot, id: crypto.randomUUID(), name };
            const published = stageCharacter(
              storage,
              character,
              (destination) => {
                for (const [key, raw] of progress) {
                  if (raw !== null) destination.setItem(key, raw);
                }
                return true;
              },
              undefined,
              true,
            );
            if (!published) return { status: "write-failed" };
            // Earlier builds can still write the original keys from a running tab.
            return { status: "migrated", character };
          });
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },

    async discardLegacy({ confirmUsableBackup = false } = {}): Promise<LegacyDiscard> {
      try {
        const result = await withLock<LegacyDiscard>(slotKey(legacySlot), async () => {
          const storage = getStorage();
          const first = readSlot(storage, legacySlot);
          if (
            first?.legacyHandled ||
            first?.status === "occupied" ||
            first?.status === "deleting"
          ) {
            return { status: "changed" };
          }
          const { progress, load: legacy } = inspectLegacyProgress(storage);
          if (
            legacy.status !== "legacy-save" &&
            !(legacy.status === "recovery" && (!legacy.backup || confirmUsableBackup))
          ) {
            return { status: "changed" };
          }
          return {
            status: "discard-staged",
            replacement: { fingerprint: await fingerprintLegacy(progress) },
          };
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },

    list(): Slot[] {
      return slotNumbers.map((slot) => {
        try {
          const character = readSlot(getStorage(), slot);
          if (character?.status === "occupied" || character?.status === "deleting") {
            const { id, name } = character;
            const status = character.status === "occupied" ? "occupied" : "delete-pending";
            return { slot, status, id, name };
          }
          return { slot, status: "empty" };
        } catch {
          return { slot, status: "read-failed" };
        }
      });
    },

    preview({ slot, id }: CharacterIdentity) {
      try {
        const storage = getStorage();
        const entry = readSlot(storage, slot);
        return entry?.status === "occupied" && entry.id === id
          ? loadOccupiedSave(createCharacterSave(() => scopedStorage(storage, { slot, id })))
          : ({ status: "empty" } as const);
      } catch {
        return { status: "read-failed" } as const;
      }
    },

    lastPlayed(): string | null {
      try {
        return getStorage().getItem(lastPlayedKey);
      } catch {
        return null;
      }
    },

    setLastPlayed({ id }: CharacterIdentity): boolean {
      try {
        getStorage().setItem(lastPlayedKey, id);
        return true;
      } catch {
        return false;
      }
    },

    async delete({ slot, id }: CharacterIdentity, expectedName?: string): Promise<DeleteResult> {
      if (!slotNumbers.includes(slot)) return { status: "missing" };
      try {
        const result = await withLock<DeleteResult>(slotKey(slot), () => {
          const storage = getStorage();
          const character = readSlot(storage, slot);
          if (!character || character.status === "empty") return { status: "deleted" };
          if (character.id !== id || character.status === "vacant") return { status: "missing" };
          // Durably revoke access before cleanup, keeping the identity available for retry.
          if (character.status === "occupied") {
            if (expectedName !== undefined && character.name !== expectedName) {
              return { status: "name-changed" };
            }
            storage.setItem(slotKey(slot), JSON.stringify({ ...character, status: "deleting" }));
          }
          try {
            clearVacantSlot(storage, { slot, id }, character.legacyHandled);
          } catch {
            return { status: "cleanup-pending" };
          }
          return { status: "deleted" };
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },

    async rename({ slot, id }: CharacterIdentity, input: string): Promise<RenameResult> {
      if (!slotNumbers.includes(slot)) return { status: "missing" };
      if (typeof input !== "string") return { status: "write-failed" };
      const name = normalizeCharacterName(input);
      if (name === null) return { status: "invalid-name" };
      try {
        const result = await withLock<RenameResult | null>(slotKey(slot), () => {
          const storage = getStorage();
          const character = readSlot(storage, slot);
          if (character?.status !== "occupied" || character.id !== id) return { status: "missing" };
          return withNameLock<RenameResult>(() => {
            if (isNameTaken(storage, slot, name)) return { status: "duplicate-name" };
            writeOccupiedSlot(storage, { slot, id, name }, character.legacyHandled);
            return { status: "renamed" };
          });
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },

    // Hold the same lock as roster mutations for the full session, including its
    // character and playtest checkpoint writes. Competing operations return busy.
    async withCharacter<Value>(
      { slot, id }: CharacterIdentity,
      run: (handle: CharacterAccess) => Value | Promise<Value>,
    ): Promise<CharacterAccessResult<Value>> {
      if (!slotNumbers.includes(slot)) return { status: "missing" };
      let runningCallback = false;
      try {
        const result = await withLock<CharacterAccessResult<Value>>(slotKey(slot), async () => {
          const storage = getStorage();
          const character = readSlot(storage, slot);
          if (character?.status !== "occupied" || character.id !== id) return { status: "missing" };
          const scoped = scopedStorage(storage, { slot, id });
          let active = true;
          const getScopedStorage = () => {
            if (!active) throw new Error("角色存檔的寫入權已釋放");
            return scoped;
          };
          const save = createCharacterSave(getScopedStorage);
          const playtest = createPlaytestStorage(getScopedStorage);
          runningCallback = true;
          try {
            return {
              status: "opened",
              value: await run({
                save: {
                  ...save,
                  load: () => loadOccupiedSave(save),
                  writeNewCharacter: () => false,
                },
                playtest,
              }),
            };
          } finally {
            active = false;
          }
        });
        return result ?? { status: "busy" };
      } catch (error) {
        if (runningCallback) throw error;
        return { status: "read-failed" };
      }
    },

    async create(
      slot: CharacterSlotNumber,
      input: string,
      character: Character,
      downed?: DownedCharacter | null,
      replacement?: LegacyReplacement,
    ): Promise<CreateResult> {
      if (!slotNumbers.includes(slot)) return { status: "write-failed" };
      if (typeof input !== "string") return { status: "write-failed" };
      const name = normalizeCharacterName(input);
      if (name === null) return { status: "invalid-name" };
      try {
        const result = await withLock<CreateResult | null>(slotKey(slot), async () => {
          const storage = getStorage();
          const current = readSlot(storage, slot);
          if (current?.status === "occupied") return { status: "occupied" };
          if (current?.status === "deleting") return { status: "cleanup-pending" };
          let legacyProgress: Map<string, string | null> | undefined;
          if (slot === legacySlot && !current?.legacyHandled) {
            if (replacement) {
              const { progress } = inspectLegacyProgress(storage);
              const fingerprint = await fingerprintLegacy(progress);
              if (fingerprint.some((raw, index) => raw !== replacement.fingerprint[index])) {
                return { status: "legacy-pending" };
              }
              legacyProgress = progress;
            } else if (createCharacterSave(() => storage).load().status !== "empty") {
              return { status: "legacy-pending" };
            }
          }
          return withNameLock<CreateResult>(() => {
            if (isNameTaken(storage, slot, name)) return { status: "duplicate-name" };
            if (legacyProgress) {
              for (const [key, raw] of legacyProgress) {
                if (storage.getItem(key) !== raw) return { status: "legacy-pending" };
              }
            }
            if (current?.status === "vacant") {
              clearVacantSlot(storage, { slot, id: current.id }, current.legacyHandled);
            }
            const entry = { slot, id: crypto.randomUUID(), name };
            const published = stageCharacter(
              storage,
              entry,
              (destination) => createCharacterSave(() => destination).write(character, downed),
              current?.legacyHandled,
              legacyProgress ? true : current?.legacyHandled,
            );
            if (!published) return { status: "write-failed" };
            return { status: "created", character: entry };
          });
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },
  };
}
