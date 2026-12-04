import type { AttackType } from "./damage";
import type { MonsterDefinition } from "./meadow";

type LowHealthCondition = { readonly type: "low-health"; readonly belowPercent: number };

type SkillCondition =
  | LowHealthCondition
  | { readonly type: "chasing"; readonly beyond?: number }
  | { readonly type: "attacking" | "idle" | "hit-by-skill" };

export interface MonsterSkillTrigger {
  readonly condition: SkillCondition;
  readonly chancePerThousand: number;
  readonly cooldownMs: number;
  readonly lowHealthBonus?: LowHealthCondition & { readonly chancePerThousand: number };
}

export interface BeamRules {
  readonly type: "beam";
  readonly range: number;
  readonly width: number;
  readonly trigger: MonsterSkillTrigger;
  readonly windupMs: number;
  readonly multiplier: number;
  readonly sweep?: {
    readonly range: number;
    readonly trigger: MonsterSkillTrigger;
    readonly halfAngle: number;
    readonly multiplier: number;
  };
}

export type AttackPattern =
  | BeamRules
  | { readonly type: "none" }
  | {
      readonly type: "dash";
      readonly triggerRange: number;
      readonly windupMs: number;
      readonly durationMs: number;
      readonly speed: number;
      readonly hitRadius: number;
      readonly trigger: MonsterSkillTrigger;
      readonly multiplier: number;
    }
  | {
      readonly type: "charge";
      readonly triggerRange: number;
      readonly windupMs: number;
      readonly durationMs: number;
      readonly speed: number;
      readonly maxDistance: number;
      readonly trigger: MonsterSkillTrigger;
      readonly multiplier: number;
    };

export type AimedAttackType = "beam" | "sweep";

const damageTypeByAttack = {
  beam: "non-melee",
  charge: "melee",
  dash: "melee",
  none: "melee",
  sweep: "melee",
} as const satisfies Record<AttackPattern["type"] | AimedAttackType, AttackType>;

export function damageTypeForAttack(type: keyof typeof damageTypeByAttack): AttackType {
  return damageTypeByAttack[type];
}

export function attackTypesFor(pattern: AttackPattern): readonly AttackType[] {
  const primary = damageTypeForAttack(pattern.type);
  return pattern.type === "beam" && pattern.sweep
    ? [primary, damageTypeForAttack("sweep")]
    : [primary];
}

export function basicAttackNeedsSight(kind: MonsterDefinition): boolean {
  return kind.basicAttackType === "non-melee" || kind.basicAttackRequiresSight === true;
}

export function followsTargetAroundObstacles(kind: MonsterDefinition): boolean {
  return kind.attackPattern.type === "beam" || basicAttackNeedsSight(kind);
}
