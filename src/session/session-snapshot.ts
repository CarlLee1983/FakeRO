import {
  type Character,
  createCharacter,
  type EquipmentAction,
  type Stats,
} from "../domain/character";
import type { IronGuardSkillId } from "../domain/character-progression";
import type { DownedCharacter, ReviveVitals } from "../domain/death";
import type { HotbarChange } from "../domain/hotbar";
import type { HuntEvent } from "../domain/hunt";
import type { EquipmentInstanceId, EquipmentPosition } from "../domain/inventory";
import type { IronGuardTrialProgress } from "../domain/iron-guard-trial";
import type { Id } from "../domain/meadow";
import type { SaveLoadResult } from "../storage/character-save";
import type { PlaytestStorage } from "../storage/playtest-record";

export interface PlaytestOptions {
  readonly storage: PlaytestStorage;
  readonly now: () => number;
}

export type PickupNotice =
  | { readonly type: "rare"; readonly name: string }
  | {
      readonly type: "blocked";
      readonly name: string;
      readonly reason: Extract<HuntEvent, { type: "pickup-blocked" }>["reason"];
    };

export const noPickupNotices: readonly PickupNotice[] = [];
export const noQuestProgressNotices: readonly string[] = [];

export type TrialOutcome =
  | "death"
  | "timeout"
  | "left"
  | "reload"
  | "completed"
  | "reward-unavailable";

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

export function townSnapshot(loaded?: SaveLoadResult): SessionSnapshot {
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
