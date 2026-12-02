import type { AttackType } from "./damage";

export interface BeamRules {
  readonly type: "beam";
  readonly range: number;
  readonly width: number;
  readonly intervalMs: number;
  readonly windupMs: number;
  readonly multiplier: number;
  readonly sweep?: {
    readonly range: number;
    readonly halfAngle: number;
    readonly multiplier: number;
  };
}

export type AttackPattern =
  | BeamRules
  | {
      readonly type: "melee";
      readonly range: number;
      readonly intervalMs: number;
      readonly requiresSight?: true;
      readonly windupMs: number;
      readonly multiplier: number;
    }
  | {
      readonly type: "dash";
      readonly triggerRange: number;
      readonly windupMs: number;
      readonly durationMs: number;
      readonly speed: number;
      readonly hitRadius: number;
      readonly cooldownMs: number;
      readonly multiplier: number;
    }
  | {
      readonly type: "charge";
      readonly triggerRange: number;
      readonly windupMs: number;
      readonly durationMs: number;
      readonly speed: number;
      readonly maxDistance: number;
      readonly cooldownMs: number;
      readonly multiplier: number;
    };

export type AimedAttackType = "beam" | "sweep";

const damageTypeByAttack = {
  beam: "non-melee",
  charge: "melee",
  dash: "melee",
  melee: "melee",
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

export function followsTargetAroundObstacles(pattern: AttackPattern): boolean {
  return pattern.type === "beam" || (pattern.type === "melee" && pattern.requiresSight === true);
}
