import type { Character } from "./character";
import type { HuntState } from "./hunt";
import type { Id } from "./meadow";

export const firstAid = {
  id: "first-aid" as "first-aid" & Id<"skill">,
  name: "急救",
  healing: 10,
  spCost: 3,
  delayMs: 1000,
} as const;

export type FirstAidCastOutcome =
  | { readonly type: "healed"; readonly recovered: number }
  | { readonly type: "locked" | "downed" | "full-health" | "insufficient-sp" | "skill-delay" };

export interface FirstAidCastResult {
  readonly state: HuntState;
  readonly outcome: FirstAidCastOutcome;
}

export function castFirstAid(state: HuntState, character: Character): FirstAidCastResult {
  if (state.health <= 0) return { state, outcome: { type: "downed" } };
  if (!character.skills.firstAid) return { state, outcome: { type: "locked" } };
  if (state.health >= character.maxHealth) return { state, outcome: { type: "full-health" } };
  if (state.sp < firstAid.spCost) return { state, outcome: { type: "insufficient-sp" } };
  if (state.skillDelayRemainingMs > 0) return { state, outcome: { type: "skill-delay" } };

  const recovered = Math.min(firstAid.healing, character.maxHealth - state.health);
  return {
    state: {
      ...state,
      health: state.health + recovered,
      sp: state.sp - firstAid.spCost,
      skillDelayRemainingMs: firstAid.delayMs,
    },
    outcome: { type: "healed", recovered },
  };
}
