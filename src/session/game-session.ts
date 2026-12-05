import {
  allocateStats,
  type Character,
  changeEquipment,
  createCharacter,
  type EquipmentAction,
  gainHuntReward,
  gainLoot,
  learnBasicSkill,
  type Stats,
  useRedPotion,
} from "../domain/character";
import { windmillTownId } from "../domain/character-progression";
import {
  capReviveVitals,
  deathExperienceLoss,
  type ExperienceLoss,
  type ReviveVitals,
  reviveAtSavePoint,
} from "../domain/death";
import { castFirstAid, type FirstAidCastResult } from "../domain/first-aid";
import type { GroundDrop, HuntEvent, HuntState } from "../domain/hunt";
import { findHuntGround, huntingGroundPreviews } from "../domain/hunting-grounds";
import type { EquipmentInstanceId, EquipmentPosition } from "../domain/inventory";
import { isRareDrop } from "../domain/items";
import type { Id } from "../domain/meadow";
import {
  advancePlaytestTime,
  createPlaytestRecord,
  type PlaytestExport,
  recordPlaytestKill,
  recordPlaytestPickup,
  recordPlaytestRefine,
  recordPlaytestStatAllocation,
  recordPlaytestTownVisit,
  syncPlaytestLevels,
} from "../domain/playtest";
import {
  advanceFirstAid,
  type FirstAidOutcome,
  firstAidKillNotice,
  type QuestAction,
} from "../domain/quests";
import type { Rng } from "../domain/rng";
import { novice } from "../domain/stats";
import {
  settleTownTransaction,
  type TownTransaction,
  type TownTransactionOutcome,
} from "../domain/town-transaction";
import type { CharacterSave, SaveLoadResult } from "../storage/character-save";
import {
  getPlaytestCharacterKey,
  type PlaytestCheckpoint,
  type PlaytestStorage,
} from "../storage/playtest-record";

import { systemRng } from "./session-rng";

export type PickupNotice =
  | { readonly type: "rare"; readonly name: string }
  | {
      readonly type: "blocked";
      readonly name: string;
      readonly reason: Extract<HuntEvent, { type: "pickup-blocked" }>["reason"];
    };

const noPickupNotices: readonly PickupNotice[] = [];
const noQuestProgressNotices: readonly string[] = [];

export interface SessionSnapshot {
  readonly map: "town" | Id<"hunting-ground">;
  readonly character: Character;
  readonly downed: { readonly remainingSp: number; readonly experienceLoss: ExperienceLoss } | null;
  readonly reviveVitals: ReviveVitals | null;
  readonly saveFailed: boolean;
  readonly pickupNotices: readonly PickupNotice[];
  readonly questProgressNotices: readonly string[];
  readonly unsavedPlay: boolean;
  readonly loadProblem: Exclude<SaveLoadResult, { status: "loaded" | "empty" }> | null;
}

export type SessionCommand =
  | { type: "depart"; groundId: Id<"hunting-ground"> }
  | { type: "return-to-town" }
  | { type: "return-to-save-point" }
  | { type: "allocate-stats"; stats: Stats }
  | { type: "learn-basic-skill"; level: number }
  | {
      type: "set-equipment";
      equipmentId: EquipmentInstanceId;
      action: EquipmentAction;
      position?: EquipmentPosition;
    }
  | { type: "hunt-events"; events: readonly HuntEvent[]; remainingSp?: number }
  | { type: "visibility-changed"; hidden: boolean }
  | { type: "retry-load" }
  | { type: "play-without-saving" }
  | { type: "restore-backup" }
  | { type: "start-new-character" };

export type ConfirmationOutcome = TownTransactionOutcome | { readonly type: "town-unavailable" };

const saveIntervalMs = 2000;

interface PlaytestOptions {
  readonly storage: PlaytestStorage;
  readonly now: () => number;
}

function townSnapshot(loaded?: SaveLoadResult): SessionSnapshot {
  return {
    map: "town",
    character: loaded?.status === "loaded" ? loaded.character : createCharacter(),
    downed: null,
    reviveVitals: null,
    saveFailed: false,
    pickupNotices: noPickupNotices,
    questProgressNotices: noQuestProgressNotices,
    unsavedPlay: false,
    loadProblem:
      loaded?.status === "recovery" ||
      loaded?.status === "read-failed" ||
      loaded?.status === "legacy-save"
        ? loaded
        : null,
  };
}

export class GameSession {
  private state: SessionSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly receipts = new Map<symbol, ConfirmationOutcome>();
  private readonly pickedUpDrops = new WeakSet<GroundDrop>();
  private dirty = false;
  private savePointWritePending = false;
  private writing = false;
  private pendingFlush = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hidden = false;
  private playtestPaused = false;
  private playtestRecord: PlaytestExport | null = null;
  private playtestSampledAt = 0;
  private playtestDirty = false;
  private playtestGeneration: number | null = null;
  private durablePlaytestCharacter: string | null = null;
  private recoverablePlaytest: PlaytestCheckpoint | null = null;

  constructor(
    private readonly saves?: CharacterSave,
    readonly rng: Rng = systemRng,
    private readonly playtest?: PlaytestOptions,
  ) {
    const loaded = saves?.load();
    this.state = townSnapshot(loaded);
    this.openPlaytest(loaded?.status === "empty", loaded?.status === "loaded");
    // Establish the v2 save on a timed checkpoint even before the character changes.
    if (this.playtestRecord && loaded?.status === "empty") this.dirty = true;
    this.scheduleSave();
  }

  getPlaytestExport(): PlaytestExport | null {
    const { playtest, playtestRecord } = this;
    if (!playtest || !playtestRecord || this.hidden || this.playtestPaused) return playtestRecord;
    const elapsedMs = Math.floor(playtest.now()) - this.playtestSampledAt;
    return advancePlaytestTime(playtestRecord, this.state.map, elapsedMs);
  }

  setPlaytestPaused(paused: boolean): void {
    if (!this.playtest || paused === this.playtestPaused) return;
    this.samplePlaytestTime();
    this.playtestPaused = paused;
    this.scheduleSave();
  }

  private openPlaytest(fresh: boolean, characterSaved: boolean): void {
    if (!this.playtest || this.state.loadProblem || this.state.unsavedPlay) return;
    const { character } = this.state;
    const generation = this.saves?.generation ? this.saves.generation() : 0;
    const identity = generation === null ? null : { generation, character };
    const result = fresh || !identity ? null : this.playtest.storage.load(identity);
    if (!identity || result?.status === "read-failed") {
      this.state = { ...this.state, loadProblem: { status: "read-failed" } };
      return;
    }
    this.playtestGeneration = generation;
    const stored = result?.status === "loaded" ? result.record : null;
    this.durablePlaytestCharacter = characterSaved ? getPlaytestCharacterKey(character) : null;
    this.recoverablePlaytest = stored ? { identity, record: stored } : null;
    this.playtestRecord = stored
      ? syncPlaytestLevels(stored, character)
      : createPlaytestRecord(character);
    this.playtestSampledAt = Math.floor(this.playtest.now());
    this.playtestDirty = this.playtestRecord !== stored;
  }

  private samplePlaytestTime(): void {
    if (!this.playtest || !this.playtestRecord) return;
    const now = Math.max(this.playtestSampledAt, Math.floor(this.playtest.now()));
    const elapsedMs = now - this.playtestSampledAt;
    this.playtestSampledAt = now;
    if (!this.hidden && !this.playtestPaused) {
      this.updatePlaytest(advancePlaytestTime(this.playtestRecord, this.state.map, elapsedMs));
    }
  }

  private updatePlaytest(record: PlaytestExport): void {
    if (this.playtestRecord === record) return;
    this.playtestRecord = record;
    this.playtestDirty = true;
  }

  readonly huntingGroundPreviews: readonly (typeof huntingGroundPreviews)[number][] =
    huntingGroundPreviews;

  huntGroundName(map: SessionSnapshot["map"]): string | undefined {
    return map === "town" ? undefined : findHuntGround(map)?.name;
  }

  castFirstAid(hunt: HuntState): FirstAidCastResult | undefined {
    const { map, downed, character } = this.state;
    if (map !== hunt.ground.id) return;
    if (downed) return { state: hunt, outcome: { type: "downed" } };
    return castFirstAid(hunt, character);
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

  clearQuestProgressNotices(notices = this.state.questProgressNotices): void {
    if (notices.length > 0 && this.state.questProgressNotices === notices) {
      this.commit({ ...this.state, questProgressNotices: noQuestProgressNotices }, false);
    }
  }

  private scheduleSave(): void {
    const characterPending = this.saves && this.dirty;
    const playtestPending = this.playtestRecord && (this.playtestDirty || !this.playtestPaused);
    if ((characterPending || playtestPending) && this.timer === undefined && !this.hidden) {
      this.timer = setTimeout(() => {
        this.samplePlaytestTime();
        this.commit(this.state, true);
      }, saveIntervalMs);
    }
  }

  private flushSave(): void {
    if (!(this.saves && this.dirty) && !this.playtestDirty) {
      clearTimeout(this.timer);
      this.timer = undefined;
      return;
    }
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
        const character = this.saves && this.dirty ? this.state.character : null;
        const record = this.playtestDirty || character ? this.playtestRecord : null;
        const forceCharacterWrite = this.savePointWritePending;
        this.dirty = false;
        this.playtestDirty = false;
        this.savePointWritePending = false;
        const failure = this.writeCheckpoint(character, record, forceCharacterWrite);
        const characterWriteFailed = failure === "both" || failure === "character";
        this.dirty ||= characterWriteFailed;
        this.savePointWritePending ||= characterWriteFailed && forceCharacterWrite;
        this.playtestDirty ||= failure === "both" || failure === "playtest";
        const saveFailed = failure !== null;
        if (saveFailed !== this.state.saveFailed) {
          this.state = { ...this.state, saveFailed };
        }
      } while (this.pendingFlush);
    } finally {
      this.writing = false;
    }
  }

  private writeCheckpoint(
    character: Character | null,
    record: PlaytestExport | null,
    forceCharacterWrite: boolean,
  ): "character" | "playtest" | "both" | null {
    if (!record || !this.playtest) {
      return character && this.saves && !this.saves.write(character) ? "character" : null;
    }

    const generation = this.playtestGeneration;
    if (generation === null) return character ? "both" : "playtest";
    const { storage } = this.playtest;
    const checkpoint = {
      identity: { character: character ?? this.state.character, generation },
      record,
    };
    if (character && this.saves) {
      const characterKey = getPlaytestCharacterKey(character);
      if (characterKey !== this.durablePlaytestCharacter) {
        // The pending record is visible on reload only if its matching v2 becomes durable.
        if (!storage.write(this.recoverablePlaytest, checkpoint) || !this.saves.write(character)) {
          return "both";
        }
        this.durablePlaytestCharacter = characterKey;
        // Even if promotion fails, reloading this v2 can recover its matching pending record.
        this.recoverablePlaytest = checkpoint;
      } else if (forceCharacterWrite && !this.saves.write(character)) {
        return "both";
      }
    }
    if (!storage.write(checkpoint)) return "playtest";
    this.recoverablePlaytest = checkpoint;
    return null;
  }

  private commit(next: SessionSnapshot, forceSave: boolean): void {
    const previous = this.state;
    const characterChanged = next.character !== previous.character;
    const { character, reviveVitals } = next;
    this.state = next;
    if (next.map === "town" && characterChanged && reviveVitals) {
      const capped = capReviveVitals(reviveVitals, character);
      if (capped !== reviveVitals) this.state = { ...next, reviveVitals: capped };
    }
    if (!next.unsavedPlay && characterChanged) this.dirty = true;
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

  private resumeAfterLoad(loaded: SaveLoadResult | undefined, replaced = false): void {
    this.state = townSnapshot(loaded);
    const empty = loaded?.status === "empty";
    this.openPlaytest(empty || replaced, loaded?.status === "loaded");
    if (this.playtestRecord && empty) this.dirty = true;
    if (replaced) this.flushSave();
    this.scheduleSave();
    this.notify();
  }

  private resolveLoadProblem(command: SessionCommand): void {
    const { loadProblem } = this.state;
    if (!loadProblem) return;
    if (loadProblem.status === "read-failed") {
      if (command.type === "retry-load") {
        this.resumeAfterLoad(this.saves?.load());
      } else if (command.type === "play-without-saving") {
        this.publish({ ...townSnapshot(), unsavedPlay: true });
      }
      return;
    }
    if (loadProblem.status === "legacy-save") {
      if (command.type === "start-new-character" && this.saves) {
        const character = createCharacter();
        const saved = this.saves.writeNewCharacter
          ? this.saves.writeNewCharacter(character)
          : this.saves.write(character);
        if (saved) {
          this.resumeAfterLoad({ status: "loaded", character }, true);
        } else if (!this.state.saveFailed) {
          this.publish({ ...this.state, saveFailed: true });
        }
      }
      return;
    }
    if (!this.saves) return;

    const character =
      command.type === "start-new-character"
        ? createCharacter()
        : command.type === "restore-backup"
          ? loadProblem.backup
          : null;
    if (character) {
      const fresh = command.type === "start-new-character";
      const saved =
        fresh && this.saves.writeNewCharacter
          ? this.saves.writeNewCharacter(character)
          : this.saves.write(character);
      if (saved) {
        this.resumeAfterLoad({ status: "loaded", character }, fresh);
      } else if (!this.state.saveFailed) {
        this.publish({ ...this.state, saveFailed: true });
      }
    }
  }

  acceptFirstAid(npc: string): FirstAidOutcome | "unavailable" {
    return this.interactWithFirstAid({ type: "talk", npc });
  }

  turnInFirstAid(npc: string, itemId: string): FirstAidOutcome | "unavailable" {
    return this.interactWithFirstAid({ type: "turn-in-item", npc, itemId });
  }

  private interactWithFirstAid(action: QuestAction): FirstAidOutcome | "unavailable" {
    const previous = this.state;
    if (previous.map !== "town" || previous.loadProblem) return "unavailable";

    this.samplePlaytestTime();
    const { character, outcome } = advanceFirstAid(previous.character, action);
    if (character !== previous.character) this.commit({ ...previous, character }, true);
    return outcome;
  }

  setSavePoint(): "saved" | "unavailable" | "save-failed" {
    const previous = this.state;
    if (previous.map !== "town" || previous.loadProblem || this.writing) return "unavailable";
    if (previous.unsavedPlay) return "save-failed";

    this.samplePlaytestTime();
    this.savePointWritePending = true;
    this.commit(
      { ...previous, character: { ...previous.character, savePoint: windmillTownId } },
      true,
    );
    return this.state.saveFailed ? "save-failed" : "saved";
  }

  confirmTransaction(confirmationId: symbol, transaction: TownTransaction): ConfirmationOutcome {
    const receipt = this.receipts.get(confirmationId);
    if (receipt) return receipt;

    this.samplePlaytestTime();
    const previous = this.state;
    const { character, outcome } =
      previous.map === "town" && !previous.loadProblem
        ? settleTownTransaction(previous.character, transaction, this.rng)
        : { character: previous.character, outcome: { type: "town-unavailable" } as const };

    // A storage callback or subscriber can submit the same confirmation synchronously.
    this.receipts.set(confirmationId, outcome);
    if (character !== previous.character) {
      if (
        this.playtestRecord &&
        (outcome.type === "refined" || outcome.type === "refine-no-upgrade")
      ) {
        this.updatePlaytest(recordPlaytestRefine(this.playtestRecord));
      }
      this.commit({ ...previous, character }, true);
    }
    return outcome;
  }

  dispatch(command: SessionCommand): void {
    this.samplePlaytestTime();
    if (command.type === "visibility-changed") {
      this.hidden = command.hidden;
    }
    if (this.state.loadProblem) {
      this.resolveLoadProblem(command);
      return;
    }

    let { map, character, downed, reviveVitals } = this.state;
    let forceSave = false;
    const pending: PickupNotice[] = [];
    let questProgressNotices = this.state.questProgressNotices;
    switch (command.type) {
      case "depart":
        if (map === "town" && findHuntGround(command.groundId)) map = command.groundId;
        break;
      case "return-to-town":
        if (!downed) {
          map = "town";
          reviveVitals = null;
          forceSave = true;
        }
        break;
      case "return-to-save-point":
        if (downed) {
          reviveVitals = reviveAtSavePoint(character, novice, downed.remainingSp);
          downed = null;
          map = "town";
          forceSave = true;
        }
        break;
      case "allocate-stats":
        character = allocateStats(character, command.stats);
        forceSave = character !== this.state.character;
        if (forceSave && this.playtestRecord) {
          this.updatePlaytest(recordPlaytestStatAllocation(this.playtestRecord));
        }
        break;
      case "learn-basic-skill":
        if (!downed) {
          character = learnBasicSkill(character, command.level);
          forceSave = character !== this.state.character;
        }
        break;
      case "set-equipment":
        if (!downed) {
          character = changeEquipment(
            character,
            command.equipmentId,
            command.action,
            command.position,
          );
          forceSave = character !== this.state.character;
        }
        break;
      case "visibility-changed":
        forceSave = command.hidden;
        break;
      case "hunt-events":
        if (map !== "town" && !downed) {
          for (const event of command.events) {
            if (event.type === "kill") {
              const next = gainHuntReward(character, event.reward);
              if (this.playtestRecord) {
                this.updatePlaytest(
                  recordPlaytestKill(this.playtestRecord, event.kind, character, next),
                );
              }
              character = next;
              if (!downed) {
                const quest = advanceFirstAid(character, { type: "defeat", monsterId: event.kind });
                character = quest.character;
                if (quest.outcome === "progressed") {
                  const notice = firstAidKillNotice(character.quests.firstAid);
                  if (notice) questProgressNotices = [...questProgressNotices, notice];
                  forceSave = true;
                }
              }
            } else if (event.type === "pickup" && !this.pickedUpDrops.has(event.drop)) {
              const { item } = event.drop;
              const next = gainLoot(character, item);
              if (next !== character) {
                this.pickedUpDrops.add(event.drop);
                if (isRareDrop(item)) pending.push({ type: "rare", name: item.name });
                if (this.playtestRecord) {
                  this.updatePlaytest(recordPlaytestPickup(this.playtestRecord, item));
                }
                character = next;
              }
            } else if (event.type === "pickup-blocked") {
              pending.push({ type: "blocked", name: event.drop.item.name, reason: event.reason });
            } else if (event.type === "potion-used") {
              character = useRedPotion(character);
            } else if (event.type === "player-death" && !downed) {
              const experienceLoss = deathExperienceLoss(character, novice.id);
              if (experienceLoss.base || experienceLoss.job) {
                character = {
                  ...character,
                  baseExperience: character.baseExperience - experienceLoss.base,
                  jobExperience: character.jobExperience - experienceLoss.job,
                };
              }
              downed = { remainingSp: command.remainingSp ?? 0, experienceLoss };
              reviveVitals = null;
              forceSave = true;
            }
          }
        }
        break;
      default:
        return;
    }

    if (this.playtestRecord && map === "town" && this.state.map !== "town") {
      this.updatePlaytest(recordPlaytestTownVisit(this.playtestRecord));
    }
    const { pickupNotices: previousNotices } = this.state;
    const pickupNotices =
      map === "town" || downed
        ? noPickupNotices
        : pending.length > 0
          ? [...previousNotices, ...pending]
          : previousNotices;
    if (map === "town" || downed) questProgressNotices = noQuestProgressNotices;
    const changed =
      map !== this.state.map ||
      downed !== this.state.downed ||
      reviveVitals !== this.state.reviveVitals ||
      character !== this.state.character ||
      pickupNotices !== previousNotices ||
      questProgressNotices !== this.state.questProgressNotices;
    this.commit(
      changed
        ? {
            ...this.state,
            map,
            character,
            downed,
            reviveVitals,
            pickupNotices,
            questProgressNotices,
          }
        : this.state,
      forceSave,
    );
  }
}
