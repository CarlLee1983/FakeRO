import {
  allocateStats,
  type Character,
  changeEquipment,
  createCharacter,
  type EquipmentAction,
  gainHuntReward,
  gainLoot,
  learnBasicSkill,
  learnIronGuardSkill,
  type Stats,
  useRedPotion,
} from "../domain/character";
import {
  type IronGuardActiveSkillId,
  type IronGuardSkillId,
  windmillTownId,
} from "../domain/character-progression";
import {
  capReviveVitals,
  type DownedCharacter,
  deathExperienceLoss,
  type ReviveVitals,
  reviveAtSavePoint,
} from "../domain/death";
import { castFirstAid, type FirstAidCastResult } from "../domain/first-aid";
import { changeHotbar, type HotbarChange } from "../domain/hotbar";
import type { GroundDrop, HuntEvent, HuntPositions, HuntState, LootRng } from "../domain/hunt";
import { findHuntGround, huntingGroundPreviews } from "../domain/hunting-grounds";
import type { EquipmentInstanceId, EquipmentPosition } from "../domain/inventory";
import {
  castIronGuardSkill,
  type IronGuardCastResult,
  type IronGuardSkillTarget,
} from "../domain/iron-guard-skills";
import {
  createIronGuardTrialAttempt,
  defeatIronGuardTrialMonster,
  type IronGuardTrialAttempt,
  type IronGuardTrialProgress,
  ironGuardTrialGround,
  ironGuardTrialTimeRemaining,
  resolveIronGuardTrialPosition,
  tickIronGuardTrialAttempt,
} from "../domain/iron-guard-trial";
import { isRareDrop } from "../domain/items";
import type { Id, Point } from "../domain/meadow";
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
  abandonIronGuardTrial,
  advanceFirstAid,
  advanceIronGuardTrial,
  type FirstAidOutcome,
  firstAidKillNotice,
  ironGuardTrainerId,
  ironGuardTrialId,
  isEligibleForIronGuardTrial,
  type QuestAction,
} from "../domain/quests";
import type { Rng } from "../domain/rng";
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

type TrialOutcome = "death" | "timeout" | "left" | "reload" | "completed" | "reward-unavailable";

export interface SessionSnapshot {
  readonly map: "town" | Id<"hunting-ground">;
  readonly character: Character;
  readonly downed: DownedCharacter | null;
  readonly reviveVitals: ReviveVitals | null;
  readonly saveFailed: boolean;
  readonly pickupNotices: readonly PickupNotice[];
  readonly questProgressNotices: readonly string[];
  readonly trial: IronGuardTrialProgress | null;
  readonly trialOutcome: TrialOutcome | null;
  readonly unsavedPlay: boolean;
  readonly loadProblem: Exclude<SaveLoadResult, { status: "loaded" | "empty" }> | null;
}

export type SessionCommand =
  | { type: "configure-hotbar"; change: HotbarChange }
  | { type: "depart"; groundId: Id<"hunting-ground"> }
  | { type: "return-to-town" }
  | { type: "return-to-save-point" }
  | { type: "allocate-stats"; stats: Stats }
  | { type: "learn-basic-skill"; level: number }
  | { type: "learn-iron-guard-skill"; skill: IronGuardSkillId }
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
  const trial = loaded?.status === "loaded" ? loaded.character.quests.ironGuardTrial : null;
  const downed = loaded?.status === "loaded" ? (loaded.downed ?? null) : null;
  return {
    map: "town",
    character: loaded?.status === "loaded" ? loaded.character : createCharacter(),
    downed,
    reviveVitals: null,
    saveFailed: false,
    pickupNotices: noPickupNotices,
    questProgressNotices: noQuestProgressNotices,
    trial: null,
    trialOutcome:
      downed?.cause === "iron-guard-trial"
        ? "death"
        : trial?.status === "in-progress"
          ? "reload"
          : null,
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
  private forceCharacterWritePending = false;
  private writing = false;
  private pendingFlush = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private trialTimer: ReturnType<typeof setTimeout> | undefined;
  private trialAttempt: IronGuardTrialAttempt | null = null;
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

  castIronGuardSkill(
    hunt: HuntState,
    skill: IronGuardActiveSkillId,
    positions: HuntPositions,
    target?: IronGuardSkillTarget,
    lootRng?: LootRng,
  ): IronGuardCastResult | undefined {
    const { map, downed, character } = this.state;
    if (map !== hunt.ground.id) return;
    if (downed) return { state: hunt, outcome: { type: "downed" }, events: [] };
    return castIronGuardSkill(hunt, character, skill, positions, this.rng, target, lootRng);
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
        const forceCharacterWrite = this.forceCharacterWritePending;
        this.dirty = false;
        this.playtestDirty = false;
        this.forceCharacterWritePending = false;
        const failure = this.writeCheckpoint(
          character,
          this.state.downed,
          record,
          forceCharacterWrite,
        );
        const characterWriteFailed = failure === "both" || failure === "character";
        this.dirty ||= characterWriteFailed;
        this.forceCharacterWritePending ||= characterWriteFailed && forceCharacterWrite;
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
    downed: DownedCharacter | null,
    record: PlaytestExport | null,
    forceCharacterWrite: boolean,
  ): "character" | "playtest" | "both" | null {
    if (!record || !this.playtest) {
      return character && this.saves && !this.saves.write(character, downed) ? "character" : null;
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
        if (
          !storage.write(this.recoverablePlaytest, checkpoint) ||
          !this.saves.write(character, downed)
        ) {
          return "both";
        }
        this.durablePlaytestCharacter = characterKey;
        // Even if promotion fails, reloading this v2 can recover its matching pending record.
        this.recoverablePlaytest = checkpoint;
      } else if (forceCharacterWrite && !this.saves.write(character, downed)) {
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
    if (!next.unsavedPlay) {
      const downedChanged = next.downed !== previous.downed;
      this.dirty ||= characterChanged || downedChanged;
      this.forceCharacterWritePending ||= downedChanged;
    }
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
      const downed = fresh ? undefined : loadProblem.downed;
      const saved =
        fresh && this.saves.writeNewCharacter
          ? this.saves.writeNewCharacter(character)
          : this.saves.write(character, downed);
      if (saved) {
        this.resumeAfterLoad({ status: "loaded", character, ...(downed ? { downed } : {}) }, fresh);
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
    if (previous.map !== "town" || previous.downed || previous.loadProblem) return "unavailable";

    this.samplePlaytestTime();
    const { character, outcome } = advanceFirstAid(previous.character, action);
    if (character !== previous.character) this.commit({ ...previous, character }, true);
    return outcome;
  }

  acceptIronGuardTrial(
    npc: string,
  ): ReturnType<typeof advanceIronGuardTrial>["outcome"] | "unavailable" {
    const previous = this.state;
    if (previous.map !== "town" || previous.downed || previous.loadProblem || this.writing) {
      return "unavailable";
    }
    this.samplePlaytestTime();
    const { character, outcome } = advanceIronGuardTrial(previous.character, { type: "talk", npc });
    if (character !== previous.character) {
      this.commit({ ...previous, character, trialOutcome: null }, true);
    }
    return outcome;
  }

  startIronGuardTrial(
    npc: string,
  ): "entered" | "ineligible" | "not-ready" | "wrong-npc" | "unavailable" {
    const previous = this.state;
    if (previous.map !== "town" || previous.downed || previous.loadProblem || this.writing) {
      return "unavailable";
    }
    if (npc !== ironGuardTrainerId) return "wrong-npc";
    if (previous.character.quests.ironGuardTrial.status === "completed") return "not-ready";
    if (!isEligibleForIronGuardTrial(previous.character)) return "ineligible";

    this.samplePlaytestTime();
    const { character } = advanceIronGuardTrial(previous.character, { type: "talk", npc });
    const attempt = createIronGuardTrialAttempt(Date.now());
    this.trialAttempt = attempt;
    this.trialTimer = setTimeout(this.tickIronGuardTrial, 1000);
    this.commit(
      {
        ...previous,
        character,
        map: ironGuardTrialGround.id,
        trial: attempt.progress,
        trialOutcome: null,
      },
      true,
    );
    return "entered";
  }

  abandonIronGuardTrial(): boolean {
    const previous = this.state;
    if (previous.map !== "town" || previous.downed || previous.loadProblem || this.writing) {
      return false;
    }
    const character = abandonIronGuardTrial(previous.character);
    if (character === previous.character) return false;

    this.samplePlaytestTime();
    this.commit({ ...previous, character, trialOutcome: null }, true);
    return true;
  }

  updateIronGuardTrial(playerPosition: Point): void {
    const attempt = this.trialAttempt;
    if (!attempt) return;
    const position = resolveIronGuardTrialPosition(attempt, playerPosition, Date.now());
    if (position === "timeout") {
      this.endIronGuardTrial("timeout");
      return;
    }
    if (position !== "completed") return;

    const result = advanceIronGuardTrial(this.state.character, {
      type: "clear",
      trialId: ironGuardTrialId,
    });
    if (result.outcome === "completed" || result.outcome === "reward-unavailable") {
      this.endIronGuardTrial(result.outcome, result.character);
    }
  }

  private expireIronGuardTrial(): boolean {
    if (!this.trialAttempt || ironGuardTrialTimeRemaining(this.trialAttempt, Date.now()) > 0) {
      return false;
    }
    this.endIronGuardTrial("timeout");
    return true;
  }

  private readonly tickIronGuardTrial = (): void => {
    if (!this.trialAttempt) return;
    const attempt = tickIronGuardTrialAttempt(this.trialAttempt, Date.now());
    const { remainingMs } = attempt.progress;
    if (remainingMs === 0) {
      this.endIronGuardTrial("timeout");
      return;
    }
    this.trialAttempt = attempt;
    this.trialTimer = setTimeout(this.tickIronGuardTrial, Math.min(remainingMs, 1000));
    this.commit({ ...this.state, trial: attempt.progress }, false);
  };

  private endIronGuardTrial(
    trialOutcome: TrialOutcome,
    character = this.state.character,
    downed: DownedCharacter | null = null,
  ): void {
    clearTimeout(this.trialTimer);
    this.trialTimer = undefined;
    this.trialAttempt = null;
    this.samplePlaytestTime();
    if (this.playtestRecord) {
      this.updatePlaytest(
        recordPlaytestTownVisit(syncPlaytestLevels(this.playtestRecord, character)),
      );
    }
    this.commit(
      {
        ...this.state,
        character,
        map: "town",
        downed,
        reviveVitals: null,
        questProgressNotices: noQuestProgressNotices,
        trial: null,
        trialOutcome,
      },
      true,
    );
  }

  private applyIronGuardTrialEvents(events: readonly HuntEvent[], remainingSp: number): void {
    const previous = this.state;
    let attempt = this.trialAttempt;
    if (!attempt) return;
    let { character, questProgressNotices } = previous;

    for (const event of events) {
      if (event.type === "potion-used") {
        character = useRedPotion(character);
      } else if (event.type === "player-death") {
        this.endIronGuardTrial("death", character, {
          remainingSp,
          experienceLoss: deathExperienceLoss(character),
          cause: "iron-guard-trial",
        });
        return;
      } else if (event.type === "kill") {
        const next = defeatIronGuardTrialMonster(attempt, event);
        if (next === attempt) continue;
        attempt = next;
        const quest = advanceFirstAid(character, { type: "defeat", monsterId: event.kind });
        character = quest.character;
        if (quest.outcome === "progressed") {
          const notice = firstAidKillNotice(character.quests.firstAid);
          if (notice) questProgressNotices = [...questProgressNotices, notice];
        }
      }
    }

    this.trialAttempt = attempt;
    if (character !== previous.character || attempt.progress !== previous.trial) {
      this.commit(
        { ...previous, character, trial: attempt.progress, questProgressNotices },
        questProgressNotices !== previous.questProgressNotices,
      );
    }
  }

  setSavePoint(): "saved" | "unavailable" | "save-failed" {
    const previous = this.state;
    if (previous.map !== "town" || previous.downed || previous.loadProblem || this.writing) {
      return "unavailable";
    }
    if (previous.unsavedPlay) return "save-failed";

    this.samplePlaytestTime();
    this.forceCharacterWritePending = true;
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
      previous.map === "town" && !previous.downed && !previous.loadProblem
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

    if (this.state.trial) {
      if (this.expireIronGuardTrial()) return;
      if (command.type === "hunt-events") {
        this.applyIronGuardTrialEvents(command.events, command.remainingSp ?? 0);
        return;
      }
      if (command.type === "return-to-town") {
        this.endIronGuardTrial("left");
        return;
      }
    }

    let { map, character, downed, reviveVitals, trialOutcome } = this.state;
    let forceSave = false;
    const pending: PickupNotice[] = [];
    let questProgressNotices = this.state.questProgressNotices;
    switch (command.type) {
      case "depart":
        if (
          map === "town" &&
          !downed &&
          command.groundId !== ironGuardTrialGround.id &&
          findHuntGround(command.groundId)
        ) {
          map = command.groundId;
          trialOutcome = null;
        }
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
          reviveVitals = reviveAtSavePoint(character, downed.remainingSp);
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
      case "learn-iron-guard-skill":
        if (!downed) {
          character = learnIronGuardSkill(character, command.skill);
          forceSave = character !== this.state.character;
        }
        break;
      case "learn-basic-skill":
        if (!downed) {
          character = learnBasicSkill(character, command.level);
          forceSave = character !== this.state.character;
        }
        break;
      case "configure-hotbar": {
        if (map === "town" || downed) break;
        const hotbar = changeHotbar(character, command.change);
        if (hotbar !== character.hotbar) {
          character = { ...character, hotbar };
          forceSave = true;
        }
        break;
      }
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
              const experienceLoss = deathExperienceLoss(character);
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
            trialOutcome,
            pickupNotices,
            questProgressNotices,
          }
        : this.state,
      forceSave,
    );
  }
}
