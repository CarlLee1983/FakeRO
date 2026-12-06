import { type Character, type CharacterAppearance, createCharacter } from "../domain/character";
import { characterNameKey, normalizeCharacterName } from "../domain/character-name";
import type { SaveLoadResult } from "../storage/character-save";
import type {
  CharacterIdentity,
  CharacterSlotNumber,
  createCharacterSlots,
  LegacyReplacement,
} from "../storage/character-slots";

type Slots = ReturnType<typeof createCharacterSlots>;
type Slot = ReturnType<Slots["list"]>[number];
export type RosterCharacter = Extract<Slot, CharacterIdentity> & {
  readonly preview: Character | null;
};
type RosterSlot = Exclude<Slot, CharacterIdentity> | RosterCharacter;

export type LegacyCharacter = {
  readonly status: Exclude<SaveLoadResult["status"], "empty">;
  readonly preview: Character | null;
};

interface RosterSnapshot {
  readonly slots: readonly RosterSlot[];
  readonly legacy: LegacyCharacter | null;
  readonly initialSelection: CharacterSlotNumber;
}

function savedCharacter(save: SaveLoadResult): Character | null {
  if (save.status === "loaded") return save.character;
  if (save.status === "recovery") return save.backup;
  return null;
}

export function createCharacterRoster(storage: Slots) {
  function readSnapshot(): RosterSnapshot {
    const slots = storage
      .list()
      .map(
        (slot): RosterSlot =>
          slot.status === "occupied"
            ? { ...slot, preview: savedCharacter(storage.preview(slot)) }
            : slot.status === "delete-pending"
              ? { ...slot, preview: null }
              : slot,
      );
    const lastPlayed = storage.lastPlayed();
    const occupied = slots.filter((slot) => slot.status === "occupied");
    const initialSelection =
      occupied.find((slot) => slot.id === lastPlayed)?.slot ??
      occupied[0]?.slot ??
      slots.find((slot) => slot.status === "empty")?.slot ??
      1;
    const legacy = storage.inspectLegacySave();
    return {
      slots,
      initialSelection,
      legacy:
        legacy.status === "empty"
          ? null
          : {
              status: legacy.status,
              preview: savedCharacter(legacy),
            },
    };
  }

  let snapshot = readSnapshot();
  const listeners = new Set<() => void>();
  let unsubscribeStorage: (() => void) | undefined;

  function refresh() {
    snapshot = readSnapshot();
    for (const listener of listeners) listener();
  }

  async function update<Result>(operation: Promise<Result>): Promise<Result> {
    const result = await operation;
    refresh();
    return result;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!unsubscribeStorage) {
        unsubscribeStorage = storage.subscribe(refresh);
        refresh();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          unsubscribeStorage?.();
          unsubscribeStorage = undefined;
        }
      };
    },
    refresh,
    checkName(input: string) {
      const name = normalizeCharacterName(input);
      if (!name) return { status: "invalid-name" } as const;
      const key = characterNameKey(name);
      const taken = storage
        .list()
        .some((slot) => slot.status === "occupied" && characterNameKey(slot.name) === key);
      return taken ? ({ status: "duplicate-name" } as const) : ({ status: "valid", name } as const);
    },
    create: (
      slot: CharacterSlotNumber,
      name: string,
      appearance: CharacterAppearance,
      replacement?: LegacyReplacement,
    ) => update(storage.create(slot, name, createCharacter(appearance), undefined, replacement)),
    rename: (identity: CharacterIdentity, name: string) => update(storage.rename(identity, name)),
    delete: (identity: CharacterIdentity, name: string) => update(storage.delete(identity, name)),
    migrateLegacyCharacter: (name: string, source: "primary" | "backup") =>
      update(storage.migrateLegacy(name, source)),
    discardLegacySave: (confirmUsableBackup: boolean) =>
      update(storage.discardLegacy({ confirmUsableBackup })),
  };
}

export type CharacterRoster = ReturnType<typeof createCharacterRoster>;
export type { CharacterIdentity, CharacterSlotNumber, LegacyReplacement };
