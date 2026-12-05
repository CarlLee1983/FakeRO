import { rollPhysicalSkill } from "./basic-combat";
import { hasSight } from "./beam";
import type { Character } from "./character";
import type { IronGuardActiveSkillId, IronGuardSkillId } from "./character-progression";
import {
  damageHuntMonster,
  type HuntEvent,
  type HuntPositions,
  type HuntState,
  type LootRng,
} from "./hunt";
import { isInside } from "./hunting-ground";
import type { Point } from "./meadow";
import type { Rng } from "./rng";

const cellSize = 32;

export const ironGuardSkillData = {
  "weapon-training": {
    name: "武裝訓練",
    target: "passive",
    details: (level: number) => `裝備鐵衛可用的武器時，攻擊 +${level}`,
  },
  "guard-training": {
    name: "守勢訓練",
    target: "passive",
    details: (level: number) => `軟 DEF +${level}`,
  },
  "rest-recovery": {
    name: "整息",
    target: "passive",
    details: (level: number) => `坐下時每次自然回復額外 +${level} HP`,
  },
  "guard-break": {
    name: "破勢擊",
    target: "monster",
    range: 2,
    baseSp: 4,
    delayMs: 600,
    multiplier: (level: number) => 100 + 8 * level,
    details(level: number) {
      return `${this.range} 格內單體，${this.multiplier(level)}% 物理傷害`;
    },
  },
  "whirlwind-slash": {
    name: "迴旋斬",
    target: "self",
    radius: 2,
    baseSp: 6,
    delayMs: 900,
    multiplier: (level: number) => 60 + 6 * level,
    details(level: number) {
      return `周圍 ${this.radius} 格，${this.multiplier(level)}% 物理傷害`;
    },
  },
  "ground-shock": {
    name: "踏地震擊",
    target: "ground",
    range: 3,
    radius: 1,
    baseSp: 7,
    delayMs: 900,
    multiplier: (level: number) => 55 + 5 * level,
    details(level: number) {
      return `指定 ${this.range} 格內的地面，落點周圍 ${this.radius} 格受 ${this.multiplier(level)}% 物理傷害`;
    },
  },
  "iron-wall": {
    name: "鐵壁",
    target: "self",
    baseSp: 5,
    delayMs: 700,
    durationMs: 5000,
    hardDef: (level: number) => 2 + level,
    details(level: number) {
      return `自身硬 DEF +${this.hardDef(level)}，持續 ${this.durationMs / 1000} 秒`;
    },
  },
} as const;

export function isIronGuardActiveSkill(skill: IronGuardSkillId): skill is IronGuardActiveSkillId {
  return ironGuardSkillData[skill].target !== "passive";
}

export type IronGuardSkillTarget =
  | { readonly type: "monster"; readonly id: number }
  | { readonly type: "ground"; readonly point: Point };

export type IronGuardCastOutcome = {
  readonly type:
    | "cast"
    | "locked"
    | "downed"
    | "insufficient-sp"
    | "skill-delay"
    | "invalid-target";
};

export interface IronGuardCastResult {
  readonly state: HuntState;
  readonly outcome: IronGuardCastOutcome;
  readonly events: readonly HuntEvent[];
}

function withinCells(from: Point, to: Point, cells: number): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) <= cells * cellSize;
}

function targetPoint(
  state: HuntState,
  skill: IronGuardActiveSkillId,
  { player, monsters }: HuntPositions,
  target?: IronGuardSkillTarget,
): Point | undefined {
  const data = ironGuardSkillData[skill];
  if (data.target === "self") return target === undefined ? player : undefined;
  if (target?.type !== data.target) return;
  const point = target.type === "ground" ? target.point : monsters[target.id];
  if (
    !point ||
    !withinCells(player, point, data.range) ||
    !hasSight(player, point, state.ground.obstacles)
  ) {
    return;
  }
  if (target.type === "ground") {
    if (!isInside(point, { x: 0, y: 0, ...state.ground.world })) return;
    if (state.ground.obstacles.some((obstacle) => isInside(point, obstacle))) return;
  } else if (!state.monsters.some((monster) => monster.id === target.id && monster.health > 0)) {
    return;
  }
  return point;
}

export function isIronGuardSkillTargetLegal(
  state: HuntState,
  skill: IronGuardActiveSkillId,
  positions: HuntPositions,
  target?: IronGuardSkillTarget,
): boolean {
  return targetPoint(state, skill, positions, target) !== undefined;
}

export function castIronGuardSkill(
  state: HuntState,
  character: Character,
  skill: IronGuardActiveSkillId,
  positions: HuntPositions,
  rng: Rng,
  target?: IronGuardSkillTarget,
  lootRng: LootRng = { roll: () => rng.next() },
): IronGuardCastResult {
  const rejected = (type: IronGuardCastOutcome["type"]): IronGuardCastResult => ({
    state,
    outcome: { type },
    events: [],
  });
  const data = ironGuardSkillData[skill];
  const level = character.skills.ironGuard[skill] ?? 0;
  if (state.health <= 0) return rejected("downed");
  if (character.job !== "iron-guard" || level === 0) return rejected("locked");
  const cost = data.baseSp + level;
  if (state.sp < cost) return rejected("insufficient-sp");
  if (state.skillDelayRemainingMs > 0) return rejected("skill-delay");
  const center = targetPoint(state, skill, positions, target);
  if (!center) return rejected("invalid-target");

  const settled = { ...state, sp: state.sp - cost, skillDelayRemainingMs: data.delayMs };
  const outcome = { type: "cast" } as const;

  if (!("multiplier" in data)) {
    const ironWall = {
      expiresAt: state.monsterSkillTimeMs + data.durationMs,
      hardDef: data.hardDef(level),
    };
    return { state: { ...settled, ironWall }, outcome, events: [] };
  }

  const facing = { x: center.x - positions.player.x, y: center.y - positions.player.y };
  const events: HuntEvent[] = [
    { type: "swing", facing: facing.x || facing.y ? facing : state.lastMovement },
  ];
  const groundDrops = [...state.groundDrops];
  const monsters = state.monsters.map((monster) => {
    const position = positions.monsters[monster.id];
    if (!position || monster.health <= 0) return monster;
    if ("radius" in data) {
      if (
        !withinCells(center, position, data.radius) ||
        !hasSight(center, position, state.ground.obstacles)
      ) {
        return monster;
      }
    } else if (target?.type !== "monster" || target.id !== monster.id) {
      return monster;
    }
    const attack = rollPhysicalSkill(character, monster.kind, data.multiplier(level), rng);
    if (!("damage" in attack)) {
      events.push({ type: "miss", target: monster.id });
      return monster;
    }
    return {
      ...damageHuntMonster(monster, position, attack.damage, lootRng, groundDrops, events),
      hitByPlayerSkill: true as const,
    };
  });
  return { state: { ...settled, monsters, groundDrops, sitting: false }, outcome, events };
}
