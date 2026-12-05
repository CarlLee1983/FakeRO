import {
  type HuntGround,
  isInside,
  type Rectangle,
  type SpawnZone,
  standardHuntRules,
} from "./hunting-ground";
import { grassRat, type Id, type Point, thornBee } from "./meadow";

export const ironGuardTrialDurationMs = 300_000;

export const ironGuardTrialGates = [
  { x: 350, y: 0, width: 32, height: 384 },
  { x: 710, y: 0, width: 32, height: 384 },
] as const satisfies readonly Rectangle[];

export const ironGuardTrialFinish = { x: 820, y: 128, width: 96, height: 128 } satisfies Rectangle;

const trialRat = {
  ...grassRat,
  reward: { baseExperience: 0, jobExperience: 0 },
  drops: { ...grassRat.drops, entries: [] as const },
};
const trialBee = {
  ...thornBee,
  reward: { baseExperience: 0, jobExperience: 0 },
  drops: { ...thornBee.drops, entries: [] as const },
};

const stages: readonly (readonly SpawnZone[])[] = [
  [
    {
      id: "trial-west-rats" as Id<"spawn-zone">,
      kind: trialRat,
      x: 130,
      y: 75,
      width: 190,
      height: 110,
      count: 2,
    },
    {
      id: "trial-west-bees" as Id<"spawn-zone">,
      kind: trialBee,
      x: 160,
      y: 210,
      width: 160,
      height: 105,
      count: 1,
    },
  ],
  [
    {
      id: "trial-east-rats" as Id<"spawn-zone">,
      kind: trialRat,
      x: 460,
      y: 75,
      width: 195,
      height: 110,
      count: 2,
    },
    {
      id: "trial-east-bees" as Id<"spawn-zone">,
      kind: trialBee,
      x: 500,
      y: 210,
      width: 165,
      height: 105,
      count: 1,
    },
  ],
];

export const ironGuardTrialGround = {
  ...standardHuntRules,
  id: "iron-guard-trial" as Id<"hunting-ground">,
  name: "鐵衛試煉場",
  world: { width: 960, height: 384 },
  arrival: { x: 80, y: 192 },
  entrance: { x: 16, y: 128, width: 104, height: 128 },
  obstacles: [],
  spawnZones: stages.flat(),
  respawnMonsters: false,
} as const satisfies HuntGround;

// createHunt numbers monsters in spawn-zone order.
export const ironGuardTrialMonsters = stages.flatMap((zones, index) =>
  zones.flatMap(({ kind, count }) =>
    Array.from({ length: count }, () => ({ kind: kind.id, stage: index + 1 })),
  ),
);

export const ironGuardTrialFinishStage = stages.length + 1;

export function ironGuardTrialObstacleLayout(stage: number): readonly Rectangle[] {
  return [...ironGuardTrialGround.obstacles, ...ironGuardTrialGates.slice(stage - 1)];
}

export interface IronGuardTrialProgress {
  readonly remainingMs: number;
  readonly stage: number;
  readonly remainingMonsters: number;
}

export interface IronGuardTrialAttempt {
  readonly deadlineMs: number;
  readonly progress: IronGuardTrialProgress;
  readonly defeated: readonly number[];
}

function trialMonsterCount(stage: number): number {
  return ironGuardTrialMonsters.filter((monster) => monster.stage === stage).length;
}

export function createIronGuardTrialAttempt(now: number): IronGuardTrialAttempt {
  return {
    deadlineMs: now + ironGuardTrialDurationMs,
    progress: {
      remainingMs: ironGuardTrialDurationMs,
      stage: 1,
      remainingMonsters: trialMonsterCount(1),
    },
    defeated: [],
  };
}

export function ironGuardTrialTimeRemaining(attempt: IronGuardTrialAttempt, now: number): number {
  return Math.max(0, Math.min(attempt.progress.remainingMs, attempt.deadlineMs - now));
}

export function tickIronGuardTrialAttempt(
  attempt: IronGuardTrialAttempt,
  now: number,
): IronGuardTrialAttempt {
  const remainingMs = ironGuardTrialTimeRemaining(attempt, now);
  return { ...attempt, progress: { ...attempt.progress, remainingMs } };
}

export function defeatIronGuardTrialMonster(
  attempt: IronGuardTrialAttempt,
  { target, kind }: { readonly target: number; readonly kind: Id<"monster"> },
): IronGuardTrialAttempt {
  const monster = ironGuardTrialMonsters[target];
  const { stage, remainingMonsters, remainingMs } = attempt.progress;
  if (monster?.stage !== stage || monster.kind !== kind || attempt.defeated.includes(target)) {
    return attempt;
  }

  const progress =
    remainingMonsters === 1
      ? { remainingMs, stage: stage + 1, remainingMonsters: trialMonsterCount(stage + 1) }
      : { remainingMs, stage, remainingMonsters: remainingMonsters - 1 };
  return { ...attempt, progress, defeated: [...attempt.defeated, target] };
}

export function resolveIronGuardTrialPosition(
  attempt: IronGuardTrialAttempt,
  position: Point,
  now: number,
): "active" | "completed" | "timeout" {
  if (ironGuardTrialTimeRemaining(attempt, now) === 0) return "timeout";
  return attempt.progress.stage === ironGuardTrialFinishStage &&
    isInside(position, ironGuardTrialFinish)
    ? "completed"
    : "active";
}
