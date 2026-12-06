import { z } from "zod";
import type { Character } from "../domain/character";
import type { DownedCharacter } from "../domain/death";
import {
  type CharacterSave,
  characterSaveStorageKeys,
  createCharacterSave,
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
  | { slot: CharacterSlotNumber; status: "empty" | "read-failed" };

type CreateResult =
  | { status: "created"; character: SlotCharacter }
  | { status: "occupied" | "write-failed" | "busy" };

type MutationResult<Success extends "deleted" | "renamed"> = {
  status: Success | "missing" | "write-failed" | "busy";
};

export interface CharacterAccess {
  readonly save: CharacterSave;
  readonly playtest: PlaytestStorage;
}

type CharacterAccessResult<Value> =
  | { status: "opened"; value: Value }
  | { status: "missing" | "read-failed" | "busy" };

const occupiedSlot = z.strictObject({
  status: z.literal("occupied"),
  id: z.uuid(),
  name: z.string(),
});
const vacantSlot = z.strictObject({ status: z.literal("vacant"), id: z.uuid() });
const slotSchema = z.discriminatedUnion("status", [occupiedSlot, vacantSlot]);

type SlotStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type WithLock = <Result>(
  key: string,
  run: () => Result | Promise<Result>,
) => Promise<Result | null>;

const withBrowserLock: WithLock = async (key, run) =>
  navigator.locks.request(key, { ifAvailable: true }, (lock) => (lock ? run() : null));

function slotKey(slot: CharacterSlotNumber): string {
  return `fakero:slot:${slot}`;
}

function readSlot(storage: SlotStorage, slot: CharacterSlotNumber) {
  const raw = storage.getItem(slotKey(slot));
  return raw === null ? null : slotSchema.parse(JSON.parse(raw));
}

function writeOccupiedSlot(storage: SlotStorage, { slot, id, name }: SlotCharacter): void {
  const entry = occupiedSlot.parse({ status: "occupied", id, name });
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

function clearVacantSlot(storage: SlotStorage, identity: CharacterIdentity): void {
  const scoped = scopedStorage(storage, identity);
  for (const key of characterSaveStorageKeys) scoped.removeItem(key);
  scoped.removeItem(playtestStorageKey);
  storage.removeItem(slotKey(identity.slot));
}

export function createCharacterSlots(getStorage: () => SlotStorage, withLock = withBrowserLock) {
  return {
    list(): Slot[] {
      return slotNumbers.map((slot) => {
        try {
          const character = readSlot(getStorage(), slot);
          return character?.status === "occupied"
            ? { slot, ...character }
            : { slot, status: "empty" };
        } catch {
          return { slot, status: "read-failed" };
        }
      });
    },

    async delete({ slot, id }: CharacterIdentity): Promise<MutationResult<"deleted">> {
      if (!slotNumbers.includes(slot)) return { status: "missing" };
      try {
        const result = await withLock<MutationResult<"deleted">>(slotKey(slot), () => {
          const storage = getStorage();
          const character = readSlot(storage, slot);
          if (!character) return { status: "deleted" };
          if (character.id !== id) return { status: "missing" };
          // Durably revoke the identity before cleanup. A retained vacancy lets reuse retry cleanup.
          if (character.status === "occupied") {
            storage.setItem(slotKey(slot), JSON.stringify({ status: "vacant", id }));
          }
          try {
            clearVacantSlot(storage, { slot, id });
          } catch {
            // Reuse of this slot will retry the cleanup.
          }
          return { status: "deleted" };
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },

    async rename(
      { slot, id }: CharacterIdentity,
      name: string,
    ): Promise<MutationResult<"renamed">> {
      if (!slotNumbers.includes(slot)) return { status: "missing" };
      try {
        const result = await withLock<MutationResult<"renamed">>(slotKey(slot), () => {
          const storage = getStorage();
          const character = readSlot(storage, slot);
          if (character?.status !== "occupied" || character.id !== id) return { status: "missing" };
          writeOccupiedSlot(storage, { slot, id, name });
          return { status: "renamed" };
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
              value: await run({ save: { ...save, writeNewCharacter: () => false }, playtest }),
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
      name: string,
      character: Character,
      downed?: DownedCharacter | null,
    ): Promise<CreateResult> {
      if (!slotNumbers.includes(slot)) return { status: "write-failed" };
      try {
        const result = await withLock<CreateResult>(slotKey(slot), () => {
          const storage = getStorage();
          const current = readSlot(storage, slot);
          if (current?.status === "occupied") return { status: "occupied" };
          if (current) clearVacantSlot(storage, { slot, id: current.id });
          const identity = { slot, id: crypto.randomUUID() };

          // Record the identity before staging its data. Publishing "occupied" is the
          // commit point; an interrupted creation can be reclaimed on the next attempt.
          storage.setItem(slotKey(slot), JSON.stringify({ status: "vacant", id: identity.id }));
          let published = false;
          try {
            const saves = createCharacterSave(() => scopedStorage(storage, identity));
            if (!saves.write(character, downed)) return { status: "write-failed" };
            writeOccupiedSlot(storage, { ...identity, name });
            published = true;
            return { status: "created", character: { ...identity, name } };
          } finally {
            if (!published) clearVacantSlot(storage, identity);
          }
        });
        return result ?? { status: "busy" };
      } catch {
        return { status: "write-failed" };
      }
    },
  };
}
