import { firstAid } from "./first-aid";
import { redPotion } from "./items";
import type { Id } from "./meadow";

export const jobIds = ["novice", "iron-guard"] as const;
export type JobId = (typeof jobIds)[number];

export const ironGuardSkills = {
  "weapon-training": null,
  "guard-training": null,
  "rest-recovery": "guard-training",
  "guard-break": "weapon-training",
  "whirlwind-slash": "guard-break",
  "ground-shock": "weapon-training",
  "iron-wall": "guard-training",
} as const;
export type IronGuardSkillId = keyof typeof ironGuardSkills;
export const ironGuardSkillIds = Object.keys(ironGuardSkills) as IronGuardSkillId[];

export const ironGuardSkillMax = 10;
export const ironGuardPrerequisiteLevel = 3;
export const firstAidRequiredKills = 5;
export const windmillTownId = "windmill-town";

export interface Skills {
  readonly basic: number;
  readonly firstAid: boolean;
  readonly ironGuard: Readonly<Partial<Record<IronGuardSkillId, number>>>;
}

type InactiveQuest = { readonly status: "not-started" } | { readonly status: "completed" };

export interface QuestLog {
  readonly firstAid:
    | InactiveQuest
    | { readonly status: "in-progress"; readonly step: "defeat-grass-rats"; readonly kills: number }
    | { readonly status: "in-progress"; readonly step: "turn-in" };
  readonly ironGuardTrial:
    | InactiveQuest
    | { readonly status: "in-progress"; readonly step: "clear-trial" };
}

export const hotbarPageCount = 2;
export const hotbarSlotsPerPage = 9;
export const activeSkillIds = [
  firstAid.id,
  "guard-break",
  "whirlwind-slash",
  "ground-shock",
  "iron-wall",
] as const satisfies readonly (typeof firstAid.id | IronGuardSkillId)[];
export type ActiveSkillId = (typeof activeSkillIds)[number];
export type IronGuardActiveSkillId = Exclude<ActiveSkillId, typeof firstAid.id>;

export type HotbarEntry =
  | { readonly type: "skill"; readonly id: ActiveSkillId }
  | { readonly type: "consumable"; readonly id: typeof redPotion.id }
  | null;

export interface CharacterProgression {
  readonly job: JobId;
  readonly skills: Skills;
  readonly quests: QuestLog;
  readonly savePoint: typeof windmillTownId;
  readonly hotbar: {
    readonly page: number;
    readonly pages: readonly (readonly HotbarEntry[])[];
  };
}

export function createDefaultProgression(): CharacterProgression {
  const pages = Array.from({ length: hotbarPageCount }, (_, page) =>
    Array.from(
      { length: hotbarSlotsPerPage },
      (_, slot): HotbarEntry =>
        page === 0 && slot === 0 ? { type: "consumable", id: redPotion.id } : null,
    ),
  );
  return {
    job: "novice",
    skills: { basic: 0, firstAid: false, ironGuard: {} },
    quests: { firstAid: { status: "not-started" }, ironGuardTrial: { status: "not-started" } },
    savePoint: windmillTownId,
    hotbar: { page: 0, pages },
  };
}

export interface LevelCurve {
  readonly id: Id<"level-curve">;
  readonly experiencePerLevel: number;
  readonly maxLevel: number;
  readonly step: {
    readonly level: number;
    readonly experience: number;
    readonly multiplier: number;
  };
  readonly lateStep?: { readonly level: number; readonly multiplier: number };
}

export const noviceJobCurve = {
  id: "job" as Id<"level-curve">,
  experiencePerLevel: 20,
  maxLevel: 10,
  step: { level: 4, experience: 90, multiplier: 1.5 },
} as const satisfies LevelCurve;

// Keep the local experience curve with a fourfold step from Job 40.
const ironGuardJobCurve = {
  ...noviceJobCurve,
  id: "iron-guard-job" as Id<"level-curve">,
  maxLevel: 50,
  step: { ...noviceJobCurve.step, multiplier: 1.15 },
  lateStep: { level: 40, multiplier: 4 },
} as const satisfies LevelCurve;

export function jobLevelCurve(job: JobId): LevelCurve {
  return job === "novice" ? noviceJobCurve : ironGuardJobCurve;
}

export function spentJobSkillPoints(job: JobId, skills: Skills): number {
  if (job === "novice") return skills.basic;
  return Object.values(skills.ironGuard).reduce((total, level) => total + level, 0);
}
