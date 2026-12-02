import {
  type Character,
  changeEquipment,
  createCharacter,
  type EquipmentAction,
  gainHuntReward,
  gainLoot,
  useRedPotion,
} from "../domain/character";
import type { HuntEvent, Rng } from "../domain/hunt";
import { findHuntGround } from "../domain/hunting-grounds";
import type { EquipmentInstanceId } from "../domain/inventory";
import { type Id, isRareDrop } from "../domain/meadow";
import {
  settleTownTransaction,
  type TownTransaction,
  type TownTransactionOutcome,
} from "../domain/town-transaction";
import type { CharacterSave, SaveLoadResult } from "../storage/character-save";

export interface SessionSnapshot {
  readonly map: "town" | Id<"hunting-ground">;
  readonly character: Character;
  readonly saveFailed: boolean;
  readonly rarePickups: readonly string[];
  readonly unsavedPlay: boolean;
  readonly loadProblem: Exclude<SaveLoadResult, { status: "loaded" | "empty" }> | null;
}

export type SessionCommand =
  | { type: "depart"; groundId: Id<"hunting-ground"> }
  | { type: "return-to-town" }
  | { type: "set-equipment"; equipmentId: EquipmentInstanceId; action: EquipmentAction }
  | { type: "hunt-events"; events: readonly HuntEvent[] }
  | { type: "visibility-changed"; hidden: boolean }
  | { type: "retry-load" }
  | { type: "play-without-saving" }
  | { type: "restore-backup" }
  | { type: "start-new-character" };

export type ConfirmationOutcome = TownTransactionOutcome | { readonly type: "town-unavailable" };

const saveIntervalMs = 2000;

function townSnapshot(loaded?: SaveLoadResult): SessionSnapshot {
  return {
    map: "town",
    character: loaded?.status === "loaded" ? loaded.character : createCharacter(),
    saveFailed: false,
    rarePickups: [],
    unsavedPlay: false,
    loadProblem: loaded?.status === "recovery" || loaded?.status === "read-failed" ? loaded : null,
  };
}

export class GameSession {
  private state: SessionSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly receipts = new Map<symbol, ConfirmationOutcome>();
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hidden = false;

  constructor(
    private readonly saves?: CharacterSave,
    private readonly refineRng: Rng = { next: Math.random },
  ) {
    this.state = townSnapshot(saves?.load());
  }

  readonly getSnapshot = (): SessionSnapshot => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private scheduleSave(): void {
    if (this.saves && this.dirty && this.timer === undefined && !this.hidden) {
      this.timer = setTimeout(() => {
        const saveFailed = this.flushSave(this.state.character);
        if (saveFailed !== this.state.saveFailed) {
          this.publish({ ...this.state, saveFailed });
        }
      }, saveIntervalMs);
    }
  }

  private flushSave(character: Character): boolean {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.dirty && this.saves) {
      this.dirty = !this.saves.write(character);
      this.scheduleSave();
      return this.dirty;
    }
    return this.state.saveFailed;
  }

  private publish(next: SessionSnapshot): void {
    this.state = next;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private resolveLoadProblem(command: SessionCommand): void {
    const { loadProblem } = this.state;
    if (!this.saves || !loadProblem) {
      return;
    }
    if (loadProblem.status === "read-failed") {
      if (command.type === "retry-load") {
        this.publish(townSnapshot(this.saves.load()));
      } else if (command.type === "play-without-saving") {
        this.publish({ ...townSnapshot(), unsavedPlay: true });
      }
      return;
    }

    const character =
      command.type === "start-new-character"
        ? createCharacter()
        : command.type === "restore-backup"
          ? loadProblem.backup
          : null;
    if (character) {
      if (this.saves.write(character)) {
        this.publish(townSnapshot({ status: "loaded", character }));
      } else if (!this.state.saveFailed) {
        this.publish({ ...this.state, saveFailed: true });
      }
    }
  }

  confirmTransaction(confirmationId: symbol, transaction: TownTransaction): ConfirmationOutcome {
    const receipt = this.receipts.get(confirmationId);
    if (receipt) return receipt;

    const previous = this.state;
    const { character, outcome } =
      previous.map === "town" && !previous.loadProblem
        ? settleTownTransaction(previous.character, transaction, this.refineRng)
        : { character: previous.character, outcome: { type: "town-unavailable" } as const };

    // A storage callback or subscriber can submit the same confirmation synchronously.
    this.receipts.set(confirmationId, outcome);
    if (character !== previous.character) {
      let { saveFailed } = previous;
      if (!previous.unsavedPlay) {
        this.dirty = true;
        saveFailed = this.flushSave(character);
      }
      this.publish({ ...this.state, character, saveFailed });
    }
    return outcome;
  }

  dispatch(command: SessionCommand): void {
    if (command.type === "visibility-changed") {
      this.hidden = command.hidden;
    }
    if (this.state.loadProblem) {
      this.resolveLoadProblem(command);
      return;
    }

    let { map, character, saveFailed } = this.state;
    let forceSave = false;
    const pickedUp: string[] = [];
    switch (command.type) {
      case "depart":
        if (map === "town" && findHuntGround(command.groundId)) map = command.groundId;
        break;
      case "return-to-town":
        map = "town";
        forceSave = true;
        break;
      case "set-equipment":
        if (map === "town") {
          character = changeEquipment(character, command.equipmentId, command.action);
          forceSave = character !== this.state.character;
        }
        break;
      case "visibility-changed":
        forceSave = command.hidden;
        break;
      case "hunt-events":
        if (map !== "town") {
          for (const event of command.events) {
            if (event.type === "kill") {
              character = gainHuntReward(character, event.reward);
            } else if (event.type === "pickup") {
              const next = gainLoot(character, event.item);
              if (next !== character && isRareDrop(event.item)) pickedUp.push(event.item.name);
              character = next;
            } else if (event.type === "potion-used") {
              character = useRedPotion(character);
            } else if (event.type === "player-death") {
              map = "town";
              forceSave = true;
            }
          }
        }
        break;
      default:
        return;
    }

    if (!this.state.unsavedPlay && character !== this.state.character) {
      this.dirty = true;
    }
    if (forceSave) {
      saveFailed = this.flushSave(character);
    } else {
      this.scheduleSave();
    }

    if (
      map !== this.state.map ||
      character !== this.state.character ||
      saveFailed !== this.state.saveFailed
    ) {
      const rarePickups = map === "town" || pickedUp.length > 0 ? pickedUp : this.state.rarePickups;
      this.publish({ ...this.state, map, character, saveFailed, rarePickups });
    }
  }
}
