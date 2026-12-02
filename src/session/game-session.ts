import {
  type Character,
  changeEquipment,
  createCharacter,
  type EquipmentAction,
  gainHuntReward,
  gainLoot,
  useRedPotion,
} from "../domain/character";
import type { GroundDrop, HuntEvent, Rng } from "../domain/hunt";
import { findHuntGround, huntingGroundPreviews } from "../domain/hunting-grounds";
import type { EquipmentInstanceId } from "../domain/inventory";
import { isRareDrop } from "../domain/items";
import type { Id } from "../domain/meadow";
import {
  settleTownTransaction,
  type TownTransaction,
  type TownTransactionOutcome,
} from "../domain/town-transaction";
import type { CharacterSave, SaveLoadResult } from "../storage/character-save";

export type PickupNotice =
  | { readonly type: "rare"; readonly name: string }
  | {
      readonly type: "blocked";
      readonly name: string;
      readonly reason: Extract<HuntEvent, { type: "pickup-blocked" }>["reason"];
    };

const noPickupNotices: readonly PickupNotice[] = [];

export interface SessionSnapshot {
  readonly map: "town" | Id<"hunting-ground">;
  readonly character: Character;
  readonly saveFailed: boolean;
  readonly pickupNotices: readonly PickupNotice[];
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
    pickupNotices: noPickupNotices,
    unsavedPlay: false,
    loadProblem: loaded?.status === "recovery" || loaded?.status === "read-failed" ? loaded : null,
  };
}

export class GameSession {
  private state: SessionSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly receipts = new Map<symbol, ConfirmationOutcome>();
  private readonly pickedUpDrops = new WeakSet<GroundDrop>();
  private dirty = false;
  private writing = false;
  private pendingFlush = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hidden = false;

  constructor(
    private readonly saves?: CharacterSave,
    private readonly refineRng: Rng = { next: Math.random },
  ) {
    this.state = townSnapshot(saves?.load());
  }

  readonly huntingGroundPreviews: readonly (typeof huntingGroundPreviews)[number][] =
    huntingGroundPreviews;

  huntGroundName(map: SessionSnapshot["map"]): string | undefined {
    return map === "town" ? undefined : findHuntGround(map)?.name;
  }

  readonly getSnapshot = (): SessionSnapshot => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  acknowledgePickupNotices(notices: readonly PickupNotice[]): void {
    // A paint can acknowledge only the snapshot it read. Later arrivals still need delivery.
    if (notices.length > 0 && this.state.pickupNotices === notices) {
      this.commit({ ...this.state, pickupNotices: noPickupNotices }, false);
    }
  }

  private scheduleSave(): void {
    if (this.saves && this.dirty && this.timer === undefined && !this.hidden) {
      this.timer = setTimeout(() => this.commit(this.state, true), saveIntervalMs);
    }
  }

  private flushSave(): void {
    if (!this.saves || !this.dirty) return;
    if (this.writing) {
      this.pendingFlush = true;
      return;
    }

    clearTimeout(this.timer);
    this.timer = undefined;
    this.writing = true;
    try {
      // A write can synchronously commit another command. Finish the current write before
      // saving the newer snapshot, even if the newer command requires an immediate save.
      do {
        this.pendingFlush = false;
        this.dirty = false;
        const saveFailed = !this.saves.write(this.state.character);
        this.dirty ||= saveFailed;
        if (saveFailed !== this.state.saveFailed) {
          this.state = { ...this.state, saveFailed };
        }
      } while (this.pendingFlush);
    } finally {
      this.writing = false;
    }
  }

  private commit(next: SessionSnapshot, forceSave: boolean): void {
    const previous = this.state;
    this.state = next;
    if (!next.unsavedPlay && next.character !== previous.character) this.dirty = true;
    if (forceSave) this.flushSave();
    if (this.writing) return;
    this.scheduleSave();
    if (this.state !== previous) this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private publish(next: SessionSnapshot): void {
    this.state = next;
    this.notify();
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
      this.commit({ ...previous, character }, true);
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

    let { map, character } = this.state;
    let forceSave = false;
    const pending: PickupNotice[] = [];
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
            } else if (event.type === "pickup" && !this.pickedUpDrops.has(event.drop)) {
              const { item } = event.drop;
              const next = gainLoot(character, item);
              if (next !== character) {
                this.pickedUpDrops.add(event.drop);
                if (isRareDrop(item)) pending.push({ type: "rare", name: item.name });
                character = next;
              }
            } else if (event.type === "pickup-blocked") {
              pending.push({ type: "blocked", name: event.drop.item.name, reason: event.reason });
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

    const { pickupNotices: previousNotices } = this.state;
    const pickupNotices =
      map === "town"
        ? noPickupNotices
        : pending.length > 0
          ? [...previousNotices, ...pending]
          : previousNotices;
    const changed =
      map !== this.state.map ||
      character !== this.state.character ||
      pickupNotices !== previousNotices;
    this.commit(changed ? { ...this.state, map, character, pickupNotices } : this.state, forceSave);
  }
}
