import { createCharacter, gainHuntReward, gainLoot, levelCurves } from "./character";
import type { Rng } from "./hunt";
import { huntGroundMonsters } from "./hunting-ground";
import { huntingGrounds } from "./hunting-grounds";
import { materialCatalog, ore } from "./items";
import type { MonsterDefinition } from "./meadow";
import { rollMonsterLoot } from "./monster-loot";
import {
  isSocketedEquipmentDrop,
  type PlaytestExport,
  playtestCalibrationV1,
  playtestMonsterIds,
} from "./playtest";
import { settleTownTransaction } from "./town-transaction";

const defaultDurationMs = 30 * 60_000;
const defaultRuns = 2_000;

export interface GrowthParameters {
  readonly playtest: PlaytestExport;
  readonly durationMs?: number;
  readonly runs?: number;
  readonly observedJobCapMs?: number;
  readonly observedStopMs?: number;
  readonly layout?: "v1" | "current";
}

type Observation =
  | { readonly status: "ranked"; readonly value: number; readonly percentile: number }
  | { readonly status: "censored"; readonly afterMs: number; readonly percentileAtLeast: number }
  | {
      readonly status: "outside-window";
      readonly value: number;
      readonly percentileAtLeast: number;
    }
  | { readonly status: "unavailable" };

type Quantiles = {
  readonly p10: number | null;
  readonly p50: number | null;
  readonly p90: number | null;
};

type MilestoneDistribution = Quantiles & {
  readonly reachedRate: number;
  readonly reachedQuantiles: Quantiles;
  readonly observed: Observation;
};

type LevelDistribution = Quantiles & {
  readonly counts: Readonly<Record<number, number>>;
  readonly observed: Observation;
};

type SimulatedFirst = Exclude<keyof PlaytestExport["firsts"], "firstStatAllocation" | "firstJob10">;

interface GrowthResult {
  readonly runs: number;
  readonly durationMs: number;
  readonly calibrationClock: CalibrationClock;
  readonly firsts: { readonly [Key in SimulatedFirst]: MilestoneDistribution };
  readonly endBaseLevel: LevelDistribution;
  readonly endJobLevel: LevelDistribution;
  readonly jobCap: MilestoneDistribution;
}

function seededRng(seed: number): Rng {
  return {
    // Mulberry32 uses 32-bit integer arithmetic.
    next() {
      seed = (seed + 0x6d2b79f5) | 0;
      let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    },
  };
}

interface HuntSegment {
  readonly durationMs: number;
  readonly totalKills: number;
  readonly weights: readonly { readonly kind: MonsterDefinition; readonly weight: number }[];
  readonly intervalMs: number;
}

interface TownSchedule {
  readonly periodMs: number;
  readonly huntPerPeriodMs: number;
  readonly townPerPeriodMs: number;
}

// Keep exact boundary events despite rounding in ratios such as 30 / 7.
function snapInteger(value: number): number {
  const nearest = Math.round(value);
  return Math.abs(value - nearest) <= Number.EPSILON * Math.abs(value) * 4 ? nearest : value;
}

interface CalibrationClock {
  readonly stopMs: number;
  readonly scale: number;
}

function calibrationClock(
  { playtest, observedStopMs, observedJobCapMs }: GrowthParameters,
  durationMs: number,
  observedHuntingMs: number,
): CalibrationClock {
  const lastObservedMs = Math.max(
    observedHuntingMs,
    observedJobCapMs ?? 0,
    ...Object.values(playtest.firsts).map((time) => time ?? 0),
  );
  const sampledAtTarget =
    durationMs === defaultDurationMs &&
    playtest.playTimeMs >= durationMs &&
    playtest.playTimeMs < durationMs + 1_000;
  const stopHint = observedStopMs ?? (sampledAtTarget ? durationMs : undefined);
  if (stopHint === undefined) return { stopMs: playtest.playTimeMs, scale: 1 };
  // A whole-second HUD reading can cover the remaining milliseconds in that second.
  const latestAllowedMs = stopHint % 1_000 === 0 ? stopHint + 999 : stopHint;
  if (
    !Number.isSafeInteger(stopHint) ||
    stopHint < 0 ||
    stopHint > playtest.playTimeMs ||
    lastObservedMs > latestAllowedMs
  ) {
    throw new RangeError("停止時間必須在匯出遊玩時間內，並涵蓋已記錄的狩獵與首達");
  }
  const stopMs = Math.max(stopHint, lastObservedMs);
  const scale =
    durationMs === defaultDurationMs && stopMs > durationMs && stopMs < durationMs + 1_000
      ? durationMs / stopMs
      : 1;
  return { stopMs, scale };
}

function calibrationGrounds({ playtest, layout }: GrowthParameters) {
  if (layout !== "current") return playtestCalibrationV1;
  const grounds = huntingGrounds.map((ground) => ({
    ground,
    monsters: (playtest.groundPlayTimeMs[ground.id] ?? 0) > 0 ? huntGroundMonsters(ground) : [],
  }));
  for (const monsterId of playtestMonsterIds) {
    if ((playtest.kills[monsterId] ?? 0) === 0) continue;
    const homes = grounds.filter(({ monsters }) => monsters.some(({ id }) => id === monsterId));
    if (homes.length !== 1) {
      throw new RangeError(`目前獵場配置無法將 ${monsterId} 的擊殺歸到唯一有遊玩時間的獵場`);
    }
  }
  return grounds;
}

function calibrate(parameters: GrowthParameters, durationMs: number) {
  const { playtest } = parameters;
  const grounds = calibrationGrounds(parameters);
  const observedHuntingMs = grounds.reduce(
    (total, { ground }) => total + (playtest.groundPlayTimeMs[ground.id] ?? 0),
    0,
  );
  const clock = calibrationClock(parameters, durationMs, observedHuntingMs);
  const calibrationMs = snapInteger(clock.stopMs * clock.scale);
  const huntingMs = observedHuntingMs * clock.scale;
  // Exports without returns schedule their non-hunting time before the first hunt.
  const initialTownMs =
    playtest.townVisits === 0 ? Math.max(0, clock.stopMs - observedHuntingMs) * clock.scale : 0;
  // Keep the exact observed hunt budget when stop-time normalization reaches the horizon.
  let activeHuntingMs =
    durationMs === calibrationMs ? huntingMs : Math.max(0, durationMs - initialTownMs);
  let town: TownSchedule | null = null;
  if (playtest.townVisits > 0 && huntingMs > 0) {
    const periodMs = calibrationMs / playtest.townVisits;
    const huntPerPeriodMs = huntingMs / playtest.townVisits;
    town = { periodMs, huntPerPeriodMs, townPerPeriodMs: periodMs - huntPerPeriodMs };
    const fullPeriods = Math.floor(snapInteger(durationMs / periodMs));
    const tailMs = Math.max(0, durationMs - fullPeriods * periodMs);
    activeHuntingMs = fullPeriods * huntPerPeriodMs + Math.min(tailMs, huntPerPeriodMs);
  }
  const scale = huntingMs > 0 ? activeHuntingMs / huntingMs : 0;
  const hunts: HuntSegment[] = grounds.map(({ ground, monsters }) => {
    let totalKills = 0;
    const weights = monsters.flatMap((kind) => {
      const kills = playtest.kills[kind.id] ?? 0;
      if (kills === 0) return [];
      totalKills += kills;
      return [{ kind, weight: kills }];
    });
    const observedMs = (playtest.groundPlayTimeMs[ground.id] ?? 0) * clock.scale;
    if (totalKills > 0 && observedMs === 0) {
      throw new RangeError(`${ground.name}有擊殺紀錄，但沒有獵場遊玩時間`);
    }
    const intervalMs = totalKills > 0 ? observedMs / totalKills : Infinity;
    return { durationMs: observedMs * scale, totalKills, weights, intervalMs };
  });
  const killsPerTrial = hunts.reduce(
    (sum, hunt) => sum + Math.floor(snapInteger(hunt.durationMs / hunt.intervalMs)),
    0,
  );
  return { hunts, town, initialTownMs, killsPerTrial, clock };
}

function* scheduledMonsters(segment: HuntSegment) {
  const weights = segment.weights.map(({ kind, weight }) => ({ kind, weight, credit: 0 }));
  const kills = Math.floor(snapInteger(segment.durationMs / segment.intervalMs));
  for (let index = 0; index < kills; index += 1) {
    // Smooth weighted round robin spreads the recorded mix through the hunt.
    let next = weights[0];
    if (!next) return;
    for (const monster of weights) {
      monster.credit += monster.weight;
      if (monster.credit > next.credit) next = monster;
    }
    next.credit -= segment.totalKills;
    yield next.kind;
  }
}

function trial(
  hunts: readonly HuntSegment[],
  town: TownSchedule | null,
  initialTownMs: number,
  durationMs: number,
  rng: Rng,
) {
  let character = createCharacter();
  const firsts: { -readonly [Key in SimulatedFirst]: number | null } = {
    firstBaseLevelUp: null,
    firstSocketedEquipment: null,
    firstRefine: null,
    firstCard: null,
  };
  let jobCap = character.jobLevel === levelCurves.job.maxLevel ? 0 : null;
  const startingWeapon = character.inventory.equipment.find(
    ({ id }) => id === character.equipped.weapon,
  );
  let groundStartMs = 0;
  let lastVisit = 0;
  const refineAtReturn = (visit: number) => {
    if (!town || !startingWeapon || visit === 0 || firsts.firstRefine !== null) return;
    const returnMs = (visit - 1) * town.periodMs + town.huntPerPeriodMs;
    if (snapInteger(returnMs / durationMs) > 1) return;
    if (!character.inventory.materials[ore.id]) return;
    // Sell the hunt proceeds while keeping one ore for the first refinement.
    for (const material of materialCatalog) {
      const held = character.inventory.materials[material.id] ?? 0;
      const quantity = held - (material.id === ore.id ? 1 : 0);
      if (quantity > 0) {
        character = settleTownTransaction(
          character,
          { type: "sell-item", itemId: material.id, quantity },
          rng,
        ).character;
      }
    }
    const { character: refined, outcome } = settleTownTransaction(
      character,
      { type: "refine", equipmentId: startingWeapon.id, from: startingWeapon.refine },
      rng,
    );
    if (outcome.type === "refined" || outcome.type === "refine-no-upgrade") {
      character = refined;
      firsts.firstRefine = snapInteger(Math.min(returnMs, durationMs));
    }
  };
  for (const hunt of hunts) {
    let index = 0;
    for (const monster of scheduledMonsters(hunt)) {
      index += 1;
      const activeMs = groundStartMs + Math.min(index * hunt.intervalMs, hunt.durationMs);
      // A kill at the return boundary can contribute its loot to that town visit.
      const visit = town ? Math.max(1, Math.ceil(snapInteger(activeMs / town.huntPerPeriodMs))) : 0;
      const townMs = town ? (visit - 1) * town.townPerPeriodMs : initialTownMs;
      const timeMs = snapInteger(Math.min(durationMs, activeMs + townMs));
      if (visit > lastVisit) refineAtReturn(lastVisit);
      lastVisit = visit;
      const previousBaseLevel = character.baseLevel;
      character = gainHuntReward(character, monster.reward);
      if (character.baseLevel > previousBaseLevel) firsts.firstBaseLevelUp ??= timeMs;
      if (character.jobLevel === levelCurves.job.maxLevel) jobCap ??= timeMs;

      for (const item of rollMonsterLoot(monster, () => rng.next())) {
        const next = gainLoot(character, item);
        if (next === character) continue;
        character = next;
        if (item.category === "card") firsts.firstCard ??= timeMs;
        if (isSocketedEquipmentDrop(item)) {
          firsts.firstSocketedEquipment ??= timeMs;
        }
      }
    }
    groundStartMs += hunt.durationMs;
  }
  refineAtReturn(lastVisit);
  return { firsts, jobCap, baseLevel: character.baseLevel, jobLevel: character.jobLevel };
}

function rank(samples: readonly number[], value: number, total: number) {
  let lower = 0;
  let tied = 0;
  for (const sample of samples) {
    if (sample < value) lower += 1;
    if (sample === value) tied += 1;
  }
  return { status: "ranked" as const, value, percentile: ((lower + tied / 2) / total) * 100 };
}

function quantiles(sorted: readonly number[], total: number): Quantiles {
  const at = (p: number) => sorted[Math.ceil(p * total) - 1] ?? null;
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9) };
}

function milestoneDistribution(
  results: readonly (number | null)[],
  value: number | null | undefined,
  clock: CalibrationClock,
  durationMs: number,
): MilestoneDistribution {
  const sorted = results.filter((sample) => sample !== null).sort((a, b) => a - b);
  const atLeast = (throughMs: number) =>
    (sorted.filter((sample) => sample <= throughMs).length / results.length) * 100;
  let observed: Observation;
  if (value === undefined) {
    observed = { status: "unavailable" };
  } else if (value === null) {
    observed = {
      status: "censored",
      afterMs: clock.stopMs,
      percentileAtLeast: atLeast(snapInteger(clock.stopMs * clock.scale)),
    };
  } else if (snapInteger(value * clock.scale) > durationMs) {
    observed = { status: "outside-window", value, percentileAtLeast: atLeast(durationMs) };
  } else {
    // Compare on the export clock so rounding during normalization cannot split ties.
    const samples =
      clock.scale === 1 ? sorted : sorted.map((sample) => snapInteger(sample / clock.scale));
    observed = rank(samples, value, results.length);
  }
  return {
    reachedRate: sorted.length / results.length,
    ...quantiles(sorted, results.length),
    reachedQuantiles: quantiles(sorted, sorted.length),
    observed,
  };
}

function levelDistribution(results: readonly number[], value: number): LevelDistribution {
  const counts: Record<number, number> = {};
  for (const level of results) counts[level] = (counts[level] ?? 0) + 1;
  return {
    counts,
    ...quantiles(
      [...results].sort((a, b) => a - b),
      results.length,
    ),
    observed: rank(results, value, results.length),
  };
}

export function simulateGrowth(parameters: GrowthParameters, seed: number): GrowthResult {
  const {
    playtest,
    durationMs = defaultDurationMs,
    runs = defaultRuns,
    observedJobCapMs,
  } = parameters;
  if (!Number.isSafeInteger(runs) || runs < 1 || !Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError("成長模擬需要正整數次數與正數遊玩時間");
  }
  const jobCapReached = playtest.jobLevel >= levelCurves.job.maxLevel;
  if (
    observedJobCapMs !== undefined &&
    (!Number.isSafeInteger(observedJobCapMs) ||
      observedJobCapMs < 0 ||
      observedJobCapMs > playtest.playTimeMs)
  ) {
    throw new RangeError("Job 封頂時間必須為遊玩時間內的整數毫秒");
  }
  const { hunts, town, initialTownMs, killsPerTrial, clock } = calibrate(parameters, durationMs);
  // Do not silently alter the observed kill interval when a file implies excessive work.
  if (killsPerTrial * runs > 10_000_000) {
    throw new RangeError("試玩紀錄推算的擊殺數過高，無法在此模擬次數內執行");
  }
  const rng = seededRng(seed);
  const results = Array.from({ length: runs }, () =>
    trial(hunts, town, initialTownMs, durationMs, rng),
  );
  const first = (key: SimulatedFirst) =>
    milestoneDistribution(
      results.map(({ firsts }) => firsts[key]),
      playtest.firsts[key],
      clock,
      durationMs,
    );
  return {
    runs,
    durationMs,
    calibrationClock: clock,
    firsts: {
      firstBaseLevelUp: first("firstBaseLevelUp"),
      firstSocketedEquipment: first("firstSocketedEquipment"),
      firstRefine: first("firstRefine"),
      firstCard: first("firstCard"),
    },
    endBaseLevel: levelDistribution(
      results.map(({ baseLevel }) => baseLevel),
      playtest.baseLevel,
    ),
    endJobLevel: levelDistribution(
      results.map(({ jobLevel }) => jobLevel),
      playtest.jobLevel,
    ),
    jobCap: milestoneDistribution(
      results.map(({ jobCap }) => jobCap),
      observedJobCapMs ?? (jobCapReached ? undefined : null),
      clock,
      durationMs,
    ),
  };
}
