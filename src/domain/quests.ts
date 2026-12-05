import { basicSkill, type Character, gainEquipment, refreshJobEquipment } from "./character";
import { firstAidRequiredKills, noviceJobCurve, type QuestLog } from "./character-progression";
import { changeStackCount } from "./inventory";
import { redPotion, straightSword } from "./items";
import { grassRat, type Id } from "./meadow";

type QuestItem =
  | { readonly stack: "materials"; readonly id: Id<"material"> }
  | { readonly stack: "consumables"; readonly id: Id<"consumable"> }
  | { readonly stack: "cards"; readonly id: Id<"card"> };

type QuestStep =
  | { readonly type: "talk"; readonly npc: string }
  | { readonly type: "defeat"; readonly monsterId: Id<"monster">; readonly amount: number }
  | {
      readonly type: "turn-in-item" | "deliver";
      readonly npc: string;
      readonly item: QuestItem;
      readonly amount: number;
    }
  | { readonly type: "turn-in-money"; readonly npc: string; readonly amount: number }
  | { readonly type: "clear"; readonly trialId: string };

export type QuestAction =
  | { readonly type: "talk" | "turn-in-money"; readonly npc: string }
  | { readonly type: "defeat"; readonly monsterId: Id<"monster"> }
  | { readonly type: "turn-in-item" | "deliver"; readonly npc: string; readonly itemId: string }
  | { readonly type: "clear"; readonly trialId: string };

type QuestFailure =
  | "not-ready"
  | "wrong-npc"
  | "wrong-item"
  | "insufficient-items"
  | "insufficient-money";

type QuestStepSettlement = { readonly character: Character } & (
  | { readonly outcome: QuestFailure | "advanced" }
  | { readonly outcome: "progressed"; readonly kills: number }
);

export function settleQuestStep(
  character: Character,
  step: QuestStep,
  action: QuestAction,
  kills = 0,
): QuestStepSettlement {
  if (action.type !== step.type) return { character, outcome: "not-ready" };
  if ("npc" in step && "npc" in action && step.npc !== action.npc) {
    return { character, outcome: "wrong-npc" };
  }
  if (step.type === "defeat" && action.type === "defeat") {
    if (action.monsterId !== step.monsterId) return { character, outcome: "not-ready" };
    if (kills + 1 < step.amount) return { character, outcome: "progressed", kills: kills + 1 };
  }
  if (step.type === "clear" && action.type === "clear" && step.trialId !== action.trialId) {
    return { character, outcome: "not-ready" };
  }
  if (step.type === "turn-in-money") {
    if (character.money < step.amount) return { character, outcome: "insufficient-money" };
    return {
      character: { ...character, money: character.money - step.amount },
      outcome: "advanced",
    };
  }
  if ("item" in step && "itemId" in action) {
    const { inventory } = character;
    const { stack, id } = step.item;
    if (id !== action.itemId) return { character, outcome: "wrong-item" };
    const counts = changeStackCount<"material" | "consumable" | "card">(
      inventory[stack],
      id,
      -step.amount,
    );
    if (counts === inventory[stack]) return { character, outcome: "insufficient-items" };
    return {
      character: { ...character, inventory: { ...inventory, [stack]: counts } },
      outcome: "advanced",
    };
  }
  return { character, outcome: "advanced" };
}

export const medicId = "medic";
export const firstAidRequiredPotions = 1;
const firstAidName = "急救";
const firstAidSteps = [
  { id: "accept", type: "talk", npc: medicId },
  {
    id: "defeat-grass-rats",
    type: "defeat",
    monsterId: grassRat.id,
    amount: firstAidRequiredKills,
    objective: "擊倒草鼠",
  },
  {
    id: "turn-in",
    type: "turn-in-item",
    npc: medicId,
    item: { stack: "consumables", id: redPotion.id },
    amount: firstAidRequiredPotions,
    objective: "向醫護繳交紅藥",
  },
] as const satisfies readonly (QuestStep & { id: string; objective?: string })[];

export type FirstAidOutcome = QuestFailure | "accepted" | "progressed" | "completed";

export function advanceFirstAid(
  character: Character,
  action: QuestAction,
): { readonly character: Character; readonly outcome: FirstAidOutcome } {
  const progress = character.quests.firstAid;
  if (progress.status === "completed") return { character, outcome: "not-ready" };
  const index =
    progress.status === "not-started"
      ? 0
      : firstAidSteps.findIndex(({ id }) => id === progress.step);
  const step = firstAidSteps[index];
  if (!step) return { character, outcome: "not-ready" };

  const result = settleQuestStep(character, step, action, "kills" in progress ? progress.kills : 0);
  const next = result.character;
  if (result.outcome === "progressed") {
    return {
      character: {
        ...next,
        quests: {
          ...next.quests,
          firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: result.kills },
        },
      },
      outcome: "progressed",
    };
  }
  if (result.outcome !== "advanced") return { character, outcome: result.outcome };

  const nextStep = firstAidSteps[index + 1];
  if (!nextStep) {
    return {
      character: {
        ...next,
        quests: { ...next.quests, firstAid: { status: "completed" } },
        skills: { ...next.skills, firstAid: true },
      },
      outcome: "completed",
    };
  }
  const firstAid: QuestLog["firstAid"] =
    nextStep.type === "defeat"
      ? { status: "in-progress", step: nextStep.id, kills: 0 }
      : { status: "in-progress", step: "turn-in" };
  return {
    character: { ...next, quests: { ...next.quests, firstAid } },
    outcome: progress.status === "not-started" ? "accepted" : "progressed",
  };
}

export const ironGuardTrainerId = "iron-guard-trainer";
export const ironGuardTrialId = "iron-guard-trial";
const ironGuardTrialIntroduction = { type: "talk", npc: ironGuardTrainerId } as const;
const ironGuardTrialClear = { type: "clear", trialId: ironGuardTrialId } as const;

export function isEligibleForIronGuardTrial(
  character: Pick<Character, "job" | "jobLevel" | "skills">,
): boolean {
  return (
    character.job === "novice" &&
    character.jobLevel === noviceJobCurve.maxLevel &&
    character.skills.basic === basicSkill.maxLevel
  );
}

type IronGuardTrialOutcome =
  | QuestFailure
  | "ineligible"
  | "accepted"
  | "completed"
  | "reward-unavailable";

export function advanceIronGuardTrial(
  character: Character,
  action: QuestAction,
): { readonly character: Character; readonly outcome: IronGuardTrialOutcome } {
  const { status } = character.quests.ironGuardTrial;
  if (status === "completed") return { character, outcome: "not-ready" };

  const step = status === "not-started" ? ironGuardTrialIntroduction : ironGuardTrialClear;
  const result = settleQuestStep(character, step, action);
  if (result.outcome !== "advanced") {
    return { character, outcome: result.outcome === "progressed" ? "not-ready" : result.outcome };
  }
  if (!isEligibleForIronGuardTrial(character)) return { character, outcome: "ineligible" };

  if (status === "in-progress") {
    const rewarded = gainEquipment(character, straightSword);
    if (rewarded === character) return { character, outcome: "reward-unavailable" };
    return {
      character: refreshJobEquipment({
        ...rewarded,
        job: "iron-guard",
        jobLevel: 1,
        jobExperience: 0,
        skills: { ...rewarded.skills, ironGuard: {} },
        quests: { ...rewarded.quests, ironGuardTrial: { status: "completed" } },
      }),
      outcome: "completed",
    };
  }

  return {
    character: {
      ...character,
      quests: {
        ...character.quests,
        ironGuardTrial: { status: "in-progress", step: "clear-trial" },
      },
    },
    outcome: "accepted",
  };
}

export function abandonIronGuardTrial(character: Character): Character {
  if (character.quests.ironGuardTrial.status !== "in-progress") return character;
  return {
    ...character,
    quests: { ...character.quests, ironGuardTrial: { status: "not-started" } },
  };
}

interface JournalEntry {
  readonly id: keyof QuestLog;
  readonly name: string;
  readonly status: "in-progress" | "completed";
  readonly objective: string | null;
  readonly count: { readonly current: number; readonly target: number } | null;
}

export function questJournal({ firstAid, ironGuardTrial }: QuestLog): readonly JournalEntry[] {
  const entries: JournalEntry[] = [];
  if (firstAid.status !== "not-started") {
    const objective =
      firstAid.status === "in-progress"
        ? firstAidSteps.find((step) => step.type !== "talk" && step.id === firstAid.step)
        : undefined;
    entries.push({
      id: "firstAid",
      name: firstAidName,
      status: firstAid.status,
      objective: objective && "objective" in objective ? objective.objective : null,
      count:
        objective && "amount" in objective
          ? { current: "kills" in firstAid ? firstAid.kills : 0, target: objective.amount }
          : null,
    });
  }
  if (ironGuardTrial.status !== "not-started") {
    entries.push({
      id: "ironGuardTrial",
      name: "鐵衛試煉",
      status: ironGuardTrial.status,
      objective: ironGuardTrial.status === "in-progress" ? "通過鐵衛試煉" : null,
      count: null,
    });
  }
  return entries;
}

export function firstAidKillNotice(next: QuestLog["firstAid"]): string | null {
  if (next.status !== "in-progress") return null;
  const kills = next.step === "turn-in" ? firstAidRequiredKills : next.kills;
  return `${firstAidName}：擊倒草鼠 ${kills}/${firstAidRequiredKills}`;
}
