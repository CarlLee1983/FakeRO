/** Pre-renewal 六維素質、加點成本與衍生公式。不依賴獵場規則。 */

export interface Stats {
  readonly str: number;
  readonly agi: number;
  readonly vit: number;
  readonly int: number;
  readonly dex: number;
  readonly luk: number;
}

export const statKeys = [
  "str",
  "agi",
  "vit",
  "int",
  "dex",
  "luk",
] as const satisfies readonly (keyof Stats)[];

/** 新角色可分配的素質點 */
export const startingStatPoints = 48;

/** 單項素質的加點上限 */
export const statCap = 99;

/** 職業資料（結構支援初心者與一轉職業）。 */
export interface JobData {
  readonly id: string;
  readonly name: string;
  /** 每 Base 級的基礎 HP 增量（整數）。實際 HP = floor((baseHp + hpPerLevel * lv) * (1 + VIT/100)) */
  readonly hpPerLevel: number;
  /** 等級 0 時的基礎 HP（lv=0 外插值，使公式在 lv=1 時給出期望值）。 */
  readonly baseHp: number;
  readonly baseHpByLevel?: readonly number[];
  /** 每 Base 級的基礎 SP 增量 */
  readonly spPerLevel: number;
  /** 等級 0 時的基礎 SP */
  readonly baseSp: number;
  /** 各武器種類的基礎攻擊動作時間（毫秒）。 */
  readonly attackMotionMs: JobAttackMotion;
}

export type WeaponType =
  | "none"
  | "dagger"
  | "one-hand-sword"
  | "two-hand-sword"
  | "spear"
  | "axe"
  | "mace"
  | "staff"
  | "bow";

type JobAttackMotion = Readonly<{ none: number } & Partial<Record<WeaponType, number>>>;

/** 初心者職業資料（Pre-renewal RO 預設）。 */
export const novice: JobData = {
  id: "novice",
  name: "初心者",
  hpPerLevel: 10,
  baseHp: 40,
  spPerLevel: 2,
  baseSp: 11,
  attackMotionMs: { none: 500, dagger: 650, "one-hand-sword": 700 },
};

// rAthena Pre-renewal Swordman, with an early HP floor relative to FakeRO's Novice.
export const ironGuard: JobData = {
  id: "iron-guard",
  name: "鐵衛",
  baseHp: novice.baseHp + 10,
  hpPerLevel: novice.hpPerLevel,
  baseHpByLevel: [
    40, 46, 53, 61, 70, 79, 89, 100, 111, 123, 136, 149, 163, 178, 194, 210, 227, 245, 263, 282,
    302, 322, 343, 365, 388, 411, 435, 460, 485, 511, 538, 565, 593, 622, 652, 682, 713, 745, 777,
    810, 844, 878, 913, 949, 986, 1023, 1061, 1100, 1139, 1179,
  ],
  baseSp: 12,
  spPerLevel: 2,
  // The merged spear and axe use the two-hand motion.
  attackMotionMs: {
    none: 400,
    dagger: 500,
    "one-hand-sword": 550,
    "two-hand-sword": 600,
    spear: 700,
    axe: 750,
    mace: 650,
  },
};

const ironGuardBonusLevels = {
  str: [2, 14, 33, 40, 47, 49, 50],
  agi: [30, 46],
  vit: [6, 18, 38, 42],
  int: [],
  dex: [10, 22, 36],
  luk: [26, 44],
} as const satisfies Record<keyof Stats, readonly number[]>;

export function ironGuardStatBonus(stat: keyof Stats, level: number): number {
  return ironGuardBonusLevels[stat].filter((threshold) => threshold <= level).length;
}

// ── 加點成本 ──────────────────────────────────────────────

/**
 * 將素質從 currentValue 升到 currentValue+1 所需的點數。
 * 公式：floor((x-1)/10)+2，其中 x 為目前數值。
 */
export function statPointCost(currentValue: number): number {
  return Math.floor((currentValue - 1) / 10) + 2;
}

/** 將單項素質從 1 升到 value 的總花費（整數，value=1 時為 0）。 */
export function pointsSpentOnStat(value: number): number {
  let total = 0;
  for (let x = 1; x < value; x++) {
    total += statPointCost(x);
  }
  return total;
}

/** 六項素質的總花費點數。 */
export function totalStatPointsSpent(stats: Stats): number {
  return (
    pointsSpentOnStat(stats.str) +
    pointsSpentOnStat(stats.agi) +
    pointsSpentOnStat(stats.vit) +
    pointsSpentOnStat(stats.int) +
    pointsSpentOnStat(stats.dex) +
    pointsSpentOnStat(stats.luk)
  );
}

/** 剩餘可分配素質點（由等級與已花點數推導）。 */
export function remainingStatPoints(baseLevel: number, stats: Stats): number {
  let earned = startingStatPoints;
  for (let previousLevel = 1; previousLevel < baseLevel; previousLevel += 1) {
    earned += Math.floor(previousLevel / 5) + 3;
  }
  return earned - totalStatPointsSpent(stats);
}

// ── Pre-renewal 衍生公式 ───────────────────────────────────

/** HIT = Base Lv + DEX */
export function hit(baseLevel: number, dex: number): number {
  return baseLevel + dex;
}

/** FLEE = Base Lv + AGI */
export function flee(baseLevel: number, agi: number): number {
  return baseLevel + agi;
}

/**
 * 素質攻擊 = STR + floor(STR/10)² + floor(DEX/5) + floor(LUK/5)
 * （全程整數除法）
 */
export function statusAtk(str: number, dex: number, luk: number): number {
  return str + Math.floor(str / 10) ** 2 + Math.floor(dex / 5) + Math.floor(luk / 5);
}

/** MATK（最大值）= INT + floor(INT/5)² */
export function matk(int: number): number {
  return int + Math.floor(int / 5) ** 2;
}

/** 軟 DEF = VIT */
export function softDef(vit: number): number {
  return vit;
}

/** 爆擊率（%）= 1 + LUK/3 */
export function critRate(luk: number): number {
  return 1 + luk / 3;
}

/** 完全迴避率（%）= 1 + LUK × 0.1 */
export function perfectDodge(luk: number): number {
  return 1 + luk * 0.1;
}

/** 軟 MDEF = INT + floor(VIT / 2) */
export function softMdef(int: number, vit: number): number {
  return int + Math.floor(vit / 2);
}

function attackMotionMs(
  job: Pick<JobData, "attackMotionMs">,
  weapon: WeaponType,
  agi: number,
  dex: number,
): number {
  const baseMotion = job.attackMotionMs[weapon] ?? job.attackMotionMs.none;
  return Math.max(100, baseMotion - Math.floor((baseMotion * (4 * agi + dex)) / 1000));
}

/** Pre-renewal 角色視窗顯示的攻速。 */
export function aspd(
  job: Pick<JobData, "attackMotionMs">,
  weapon: WeaponType,
  agi: number,
  dex: number,
): number {
  return Math.floor((2000 - attackMotionMs(job, weapon, agi, dex)) / 10);
}

/** Pre-renewal adelay = 2 × amotion，保留毫秒精度。 */
export function attackIntervalMs(
  job: Pick<JobData, "attackMotionMs">,
  weapon: WeaponType,
  agi: number,
  dex: number,
): number {
  return 2 * attackMotionMs(job, weapon, agi, dex);
}

// ── HP / SP 上限 ───────────────────────────────────────────

/** 在套 VIT 乘數前的 HP 基礎值（整數）。 */
export function baseHpAtLevel(job: JobData, baseLevel: number): number {
  return Math.max(job.baseHp + job.hpPerLevel * baseLevel, job.baseHpByLevel?.[baseLevel - 1] ?? 0);
}

/** 最大 HP = floor(baseHpAtLevel × (1 + VIT/100)) */
export function maxHp(job: JobData, baseLevel: number, vit: number): number {
  return Math.floor(baseHpAtLevel(job, baseLevel) * (1 + vit / 100));
}

/** 在套 INT 乘數前的 SP 基礎值（整數）。 */
export function baseSpAtLevel(job: JobData, baseLevel: number): number {
  return job.baseSp + job.spPerLevel * baseLevel;
}

/** 最大 SP = floor(baseSpAtLevel × (1 + INT/100)) */
export function maxSp(job: JobData, baseLevel: number, int: number): number {
  return Math.floor(baseSpAtLevel(job, baseLevel) * (1 + int / 100));
}
