import { expect, test } from "vitest";
import { experienceRequired, levelCurves } from "./character";
import { simulateGrowth } from "./growth-sim";
import { grassRat, meadow, thornBee } from "./meadow";
import { abandonedMine, caveBat } from "./mine";
import type { PlaytestExport } from "./playtest";
import { sunkenTemple, templeGatekeeper } from "./temple";

const jobCapKills = Math.ceil(
  Array.from({ length: levelCurves.job.maxLevel - 1 }, (_, index) =>
    experienceRequired(levelCurves.job, index + 1),
  ).reduce((total, required) => total + required, 0) / templeGatekeeper.reward.jobExperience,
);

function playtest(overrides: Partial<PlaytestExport> = {}): PlaytestExport {
  return {
    version: 1,
    playTimeMs: 600,
    baseLevel: 2,
    jobLevel: 1,
    firsts: {
      firstStatAllocation: null,
      firstBaseLevelUp: 600,
      firstJob10: null,
      firstSocketedEquipment: null,
      firstRefine: null,
      firstCard: null,
    },
    kills: { [grassRat.id]: 6 },
    groundPlayTimeMs: { [meadow.id]: 600 },
    townVisits: 0,
    ...overrides,
  };
}

test("repeats the same fixed-seed distributions and ranks tied first times and levels", () => {
  const parameters = { playtest: playtest(), durationMs: 600, runs: 20 };
  const result = simulateGrowth(parameters, 42);
  expect(simulateGrowth(parameters, 42)).toEqual(result);
  expect(result.firsts.firstBaseLevelUp).toEqual({
    reachedRate: 1,
    p10: 600,
    p50: 600,
    p90: 600,
    reachedQuantiles: { p10: 600, p50: 600, p90: 600 },
    observed: { status: "ranked", value: 600, percentile: 50 },
  });
  expect(result.endBaseLevel).toEqual({
    p10: 2,
    p50: 2,
    p90: 2,
    counts: { 2: 20 },
    observed: { status: "ranked", value: 2, percentile: 50 },
  });
});

test("includes time spent in town before the first hunt with no return visits", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 1_800_000,
        firsts: { ...playtest().firsts, firstBaseLevelUp: 1_800_000 },
        groundPlayTimeMs: { [meadow.id]: 600_000 },
      }),
    },
    42,
  );

  expect(result.runs).toBe(2_000);
  expect(result.firsts.firstBaseLevelUp).toMatchObject({
    reachedRate: 1,
    p10: 1_800_000,
    p50: 1_800_000,
    p90: 1_800_000,
    observed: { status: "ranked", value: 1_800_000, percentile: 50 },
  });
});

test("keeps the last kill and Job cap when normalizing a delayed export with no returns", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 1_805_400,
        baseLevel: 5,
        jobLevel: levelCurves.job.maxLevel,
        firsts: { ...playtest().firsts, firstBaseLevelUp: 1_800_094 },
        kills: { [templeGatekeeper.id]: jobCapKills },
        groundPlayTimeMs: { [sunkenTemple.id]: jobCapKills },
      }),
      observedStopMs: 1_800_000,
      observedJobCapMs: 1_800_100,
      runs: 2,
    },
    42,
  );

  expect(result.jobCap).toMatchObject({
    reachedRate: 1,
    p50: 1_800_000,
    observed: { status: "ranked", value: 1_800_100, percentile: 50 },
  });
  expect(result.firsts.firstRefine.reachedRate).toBe(0);
});

test.each([
  [1_440_099, 0],
  [1_440_100, 50],
  [1_440_101, 100],
])("ranks the observed Base time of %i ms at percentile %i after normalization", (time, rank) => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 1_805_400,
        jobLevel: levelCurves.job.maxLevel,
        firsts: { ...playtest().firsts, firstBaseLevelUp: time },
        kills: { [templeGatekeeper.id]: 7 },
        groundPlayTimeMs: { [sunkenTemple.id]: 420_000 },
      }),
      observedStopMs: 1_800_000,
      observedJobCapMs: 1_800_100,
      runs: 2,
    },
    42,
  );

  expect(result.firsts.firstBaseLevelUp.observed).toEqual({
    status: "ranked",
    value: time,
    percentile: rank,
  });
});

test("waits in town and keeps the kill interval when the horizon is shorter than the export", () => {
  const record = playtest({
    playTimeMs: 400,
    firsts: { ...playtest().firsts, firstBaseLevelUp: 225 },
    kills: { [templeGatekeeper.id]: 8 },
    groundPlayTimeMs: { [sunkenTemple.id]: 200 },
  });

  for (const durationMs of [199, 200, 224]) {
    const result = simulateGrowth({ playtest: record, durationMs, runs: 2 }, 42);
    expect(result.endBaseLevel.counts).toEqual({ 1: 2 });
  }
  const result = simulateGrowth({ playtest: record, durationMs: 225, runs: 2 }, 42);
  expect(result.firsts.firstBaseLevelUp).toMatchObject({
    p50: 225,
    observed: { status: "ranked", value: 225, percentile: 50 },
  });
});

test("keeps time on a ground with no kills and refines when the haul covers the ore and fee", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 1000,
        kills: { [grassRat.id]: 5, [templeGatekeeper.id]: 1 },
        groundPlayTimeMs: {
          [meadow.id]: 100,
          [abandonedMine.id]: 100,
          [sunkenTemple.id]: 200,
        },
        townVisits: 2,
      }),
      durationMs: 1000,
      runs: 10,
    },
    42,
  );
  // The first return at 200ms has no ore. The gatekeeper falls at 700ms after
  // the first 300ms in town. One seeded run drops enough sale value and ore.
  expect(result.firsts.firstBaseLevelUp).toMatchObject({ reachedRate: 1, p50: 700 });
  expect(result.firsts.firstRefine).toMatchObject({
    reachedRate: 0.1,
    p50: null,
    reachedQuantiles: { p50: 700 },
  });
  expect(result.firsts.firstCard.reachedRate).toBeLessThan(0.5);
  expect(result.endJobLevel.counts).toEqual({ 3: 10 });
});

test("reports a repeatable seeded rare drop among all runs and among runs that reached it", () => {
  const record = playtest();
  const parameters = {
    playtest: { ...record, firsts: { ...record.firsts, firstCard: 600 } },
    durationMs: 600,
    runs: 20,
  };
  const result = simulateGrowth(parameters, 41);
  expect(simulateGrowth(parameters, 41).firsts.firstCard).toEqual(result.firsts.firstCard);
  expect(result.firsts.firstCard).toEqual({
    reachedRate: 0.05,
    p10: null,
    p50: null,
    p90: null,
    reachedQuantiles: { p10: 100, p50: 100, p90: 100 },
    observed: { status: "ranked", value: 600, percentile: 5 },
  });
  expect(result.jobCap.observed).toEqual({
    status: "censored",
    afterMs: 600,
    percentileAtLeast: 0,
  });
});

test("uses sub-millisecond intervals and reports the simulated Job cap without inventing a human time", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 1,
        jobLevel: levelCurves.job.maxLevel,
        firsts: { ...playtest().firsts, firstBaseLevelUp: 1 },
        kills: { [templeGatekeeper.id]: jobCapKills * 2 },
        groundPlayTimeMs: { [sunkenTemple.id]: 1 },
        townVisits: 1,
      }),
      durationMs: 1,
      runs: 2,
    },
    42,
  );
  expect(result.firsts.firstBaseLevelUp.p50).toBe(1 / (jobCapKills * 2));
  expect(result.jobCap).toMatchObject({
    reachedRate: 1,
    p50: 0.5,
    observed: { status: "unavailable" },
  });
  expect(result.endJobLevel.counts).toEqual({ [levelCurves.job.maxLevel]: 2 });
});

test("does not count unfinished kills or lose the human endpoint level rank to export delay", () => {
  const result = simulateGrowth({ playtest: playtest(), durationMs: 99, runs: 4 }, 42);
  expect(result.firsts.firstBaseLevelUp).toMatchObject({
    reachedRate: 0,
    p50: null,
    observed: { status: "outside-window", value: 600, percentileAtLeast: 0 },
  });
  expect(result.endBaseLevel).toMatchObject({
    counts: { 1: 4 },
    observed: { status: "ranked", value: 2, percentile: 100 },
  });
});

test("rejects a kill rate that would require excessive simulation work", () => {
  expect(() =>
    simulateGrowth(
      {
        playtest: playtest({
          playTimeMs: 1,
          groundPlayTimeMs: { [meadow.id]: 1 },
          kills: { [grassRat.id]: 10_000_001 },
        }),
        durationMs: 1,
        runs: 1,
      },
      42,
    ),
  ).toThrow("擊殺數過高");
});

test("uses the recorded kill mix rather than weighting every monster on a ground equally", () => {
  const runWithMix = (rats: number, bees: number) =>
    simulateGrowth(
      {
        playtest: playtest({
          playTimeMs: 100,
          kills: { [grassRat.id]: rats, [thornBee.id]: bees },
          groundPlayTimeMs: { [meadow.id]: 100 },
        }),
        durationMs: 100,
        runs: 100,
      },
      42,
    ).firsts.firstBaseLevelUp.p50;
  expect(runWithMix(90, 10)).toBe(6);
  expect(runWithMix(10, 90)).toBe(4);
});

test("rejects kills recorded with no elapsed time on their ground", () => {
  expect(() =>
    simulateGrowth({ playtest: playtest({ groundPlayTimeMs: {} }), runs: 1 }, 42),
  ).toThrow("獵場遊玩時間");
});

test("holds the exact recorded mix across every simulated reward sequence", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 400,
        kills: { [grassRat.id]: 1, [thornBee.id]: 3 },
        groundPlayTimeMs: { [meadow.id]: 400 },
      }),
      durationMs: 400,
      runs: 100,
    },
    42,
  );
  // One rat and three bees give 29 XP, one short of Base 2.
  expect(result.firsts.firstBaseLevelUp.reachedRate).toBe(0);
  expect(result.endBaseLevel.counts).toEqual({ 1: 100 });
});

test("selects the matching baseline or current home after bees move to the mine", () => {
  const meadowZones = meadow.spawnZones;
  const mineZones = abandonedMine.spawnZones;
  const bees = meadowZones.filter(({ kind }) => kind.id === thornBee.id);
  try {
    Object.defineProperty(meadow, "spawnZones", {
      value: meadowZones.filter(({ kind }) => kind.id !== thornBee.id),
    });
    Object.defineProperty(abandonedMine, "spawnZones", { value: [...mineZones, ...bees] });
    const bothGrounds = playtest({
      playTimeMs: 800,
      kills: { [thornBee.id]: 4 },
      groundPlayTimeMs: { [meadow.id]: 400, [abandonedMine.id]: 400 },
    });
    const parameters = { playtest: bothGrounds, durationMs: 800, runs: 2 };
    expect(simulateGrowth(parameters, 42).firsts.firstBaseLevelUp.p50).toBe(400);
    expect(
      simulateGrowth({ ...parameters, layout: "current" }, 42).firsts.firstBaseLevelUp.p50,
    ).toBe(800);

    const newExport = playtest({
      playTimeMs: 400,
      kills: { [thornBee.id]: 4 },
      groundPlayTimeMs: { [abandonedMine.id]: 400 },
    });
    expect(
      simulateGrowth({ playtest: newExport, layout: "current", durationMs: 400, runs: 2 }, 42)
        .endBaseLevel.counts,
    ).toEqual({ 2: 2 });
  } finally {
    Object.defineProperty(meadow, "spawnZones", { value: meadowZones });
    Object.defineProperty(abandonedMine, "spawnZones", { value: mineZones });
  }
});

test("accepts the observed Job 5 cap while testing a proposed Job 6 cap", () => {
  const originalCap = levelCurves.job.maxLevel;
  try {
    Object.defineProperty(levelCurves.job, "maxLevel", { value: 6 });
    const result = simulateGrowth(
      {
        playtest: playtest({
          playTimeMs: 1000,
          jobLevel: 5,
          kills: { [templeGatekeeper.id]: 5 },
          groundPlayTimeMs: { [sunkenTemple.id]: 1000 },
        }),
        observedJobCapMs: 800,
        durationMs: 1000,
        runs: 2,
      },
      42,
    );
    expect(result.jobCap).toMatchObject({
      reachedRate: 0,
      p50: null,
      observed: { status: "ranked", value: 800, percentile: 0 },
    });
  } finally {
    Object.defineProperty(levelCurves.job, "maxLevel", { value: originalCap });
  }
});

test("projects a deliberately short export at its recorded cadence through the requested horizon", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 300,
        kills: { [grassRat.id]: 3 },
        groundPlayTimeMs: { [meadow.id]: 300 },
      }),
      durationMs: 600,
      runs: 4,
    },
    42,
  );
  expect(result.firsts.firstBaseLevelUp.p50).toBe(600);
  expect(result.endBaseLevel.counts).toEqual({ 2: 4 });
});

test("normalizes the complete observed hunt across all three grounds", () => {
  const result = simulateGrowth(
    {
      playtest: playtest({
        playTimeMs: 1_800_400,
        kills: { [grassRat.id]: 5, [caveBat.id]: 1, [templeGatekeeper.id]: 1 },
        groundPlayTimeMs: {
          [meadow.id]: 600_000,
          [abandonedMine.id]: 600_000,
          [sunkenTemple.id]: 600_300,
        },
      }),
      runs: 2,
    },
    42,
  );
  expect(result.firsts.firstBaseLevelUp.p50).toBeCloseTo(1_199_800.03332778, 6);
  expect(result.endBaseLevel.counts).toEqual({ 3: 2 });
});
