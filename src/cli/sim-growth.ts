import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { levelCurves } from "../domain/character";
import { simulateGrowth } from "../domain/growth-sim";
import { simulateNoviceGrowth } from "../domain/novice-growth";
import { parsePlaytestExport } from "../storage/playtest-record";

type GrowthResult = ReturnType<typeof simulateGrowth>;
type Observation = GrowthResult["firsts"]["firstCard"]["observed"];

const seed = 42;

function formatTime(ms: number) {
  const rounded = Math.round(ms);
  const minutes = Math.floor(rounded / 60_000);
  const seconds = String(Math.floor((rounded % 60_000) / 1_000)).padStart(2, "0");
  const milliseconds = String(rounded % 1_000).padStart(3, "0");
  return `${minutes}:${seconds}.${milliseconds}`;
}

function formatObservation(observed: Observation, format: (value: number) => string) {
  switch (observed.status) {
    case "ranked":
      return `${format(observed.value)}（第 ${observed.percentile.toFixed(1)} 百分位）`;
    case "censored":
      return `未達（截至 ${formatTime(observed.afterMs)}，至少第 ${observed.percentileAtLeast.toFixed(1)} 百分位）`;
    case "outside-window":
      return `${formatTime(observed.value)}（超過模擬時限，至少第 ${observed.percentileAtLeast.toFixed(1)} 百分位）`;
    case "unavailable":
      return "匯出未記錄封頂時間";
  }
}

function times(p10: number | null, p50: number | null, p90: number | null) {
  return [p10, p50, p90].map((time) => (time === null ? "未達" : formatTime(time))).join(" / ");
}

function milestones(result: GrowthResult) {
  const row = (label: string, sample: GrowthResult["jobCap"]) => ({
    指標: label,
    達成率: `${(sample.reachedRate * 100).toFixed(1)}%`,
    "達成者 P10 / P50 / P90": times(
      sample.reachedQuantiles.p10,
      sample.reachedQuantiles.p50,
      sample.reachedQuantiles.p90,
    ),
    "全體 P10 / P50 / P90": times(sample.p10, sample.p50, sample.p90),
    實玩: formatObservation(sample.observed, formatTime),
  });
  return [
    row("首升級", result.firsts.firstBaseLevelUp),
    row("首件洞裝", result.firsts.firstSocketedEquipment),
    row("首精煉", result.firsts.firstRefine),
    row("首卡", result.firsts.firstCard),
    row("Job 封頂", result.jobCap),
  ];
}

function levels(result: GrowthResult) {
  const row = (label: string, sample: GrowthResult["endBaseLevel"]) => ({
    指標: label,
    "P10 / P50 / P90": [sample.p10, sample.p50, sample.p90].join(" / "),
    "等級（次數）": Object.entries(sample.counts)
      .map(([level, count]) => `${level}（${count}）`)
      .join("、"),
    實玩結束等級: formatObservation(sample.observed, String),
  });
  return [row("Base", result.endBaseLevel), row("Job", result.endJobLevel)];
}

function runNovice(runs: number | undefined, noviceSeed: number, promotion: boolean) {
  const result = simulateNoviceGrowth({ runs, promotion }, noviceSeed);
  const { job10, firstBaseLevelUp, cardsAtEightHours, baseLevel, deaths, kills } = result;
  const summary = (label: string, sample: typeof firstBaseLevelUp, time = false) => ({
    指標: label,
    達成率: `${(sample.reachedRate * 100).toFixed(1)}%`,
    "全體 P10 / P50 / P90": time
      ? times(sample.p10, sample.p50, sample.p90)
      : [sample.p10, sample.p50, sample.p90].map((value) => value ?? "未達").join(" / "),
  });
  console.log(
    `初心者成長模擬（${result.runs} 次，每次最多 ${formatTime(result.durationMs)}，種子 ${noviceSeed}）`,
  );
  console.table([
    summary("Job 10 達成時間", job10, true),
    ...(promotion
      ? [
          summary("完成急救", result.firstAid, true),
          summary("試煉含整備與重試", result.trialMs, true),
          summary("出生至轉職", result.promotion, true),
        ]
      : []),
    summary("首升級", firstBaseLevelUp, true),
    summary("結束 Base 等級", baseLevel),
    summary("擊殺數", kills),
    summary("倒下次數", deaths),
    summary("8 小時卡片數（草原路線推估）", cardsAtEightHours),
  ]);
  const passed = promotion ? result.promotion.withinTarget : job10.withinTarget;
  const target = `${promotion ? "出生至轉職" : "Job 10"} 門檻：P50 為 30–45 分鐘，P10、P90 在 P50 的 ±30% 內`;
  console.log(`${target}（${passed ? "通過" : "未通過"}）。`);
  console.log("全體分位數將未達成列在已達成之後。");
  if (!passed) process.exitCode = 1;
}

async function main() {
  const { positionals, values } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      "job-cap-ms": { type: "string" },
      "stop-ms": { type: "string" },
      layout: { type: "string" },
      novice: { type: "boolean" },
      promotion: { type: "boolean" },
      seed: { type: "string" },
      runs: { type: "string" },
    },
  });
  const [path] = positionals;
  const { "job-cap-ms": capTime, "stop-ms": stopTime, layout = "v1" } = values;
  if (values.novice || values.promotion) {
    if (
      (values.novice && values.promotion) ||
      positionals.length ||
      capTime !== undefined ||
      stopTime !== undefined ||
      values.layout !== undefined
    ) {
      throw new Error(
        "用法：bun run sim:growth (--novice | --promotion) [--seed <整數>] [--runs <次數>]",
      );
    }
    const runs = values.runs === undefined ? undefined : Number(values.runs.trim() || NaN);
    const noviceSeed = values.seed === undefined ? seed : Number(values.seed.trim() || NaN);
    return runNovice(runs, noviceSeed, values.promotion === true);
  }
  if (
    !path ||
    positionals.length !== 1 ||
    (layout !== "v1" && layout !== "current") ||
    values.seed !== undefined ||
    values.runs !== undefined
  ) {
    throw new Error(
      "用法：bun run sim:growth <匯出 JSON 路徑> [--layout v1|current] [--stop-ms <整數毫秒>] [--job-cap-ms <整數毫秒>]\n或：bun run sim:growth (--novice | --promotion) [--seed <整數>] [--runs <次數>]",
    );
  }
  const observedJobCapMs = capTime === undefined ? undefined : Number(capTime.trim() || NaN);
  const observedStopMs = stopTime === undefined ? undefined : Number(stopTime.trim() || NaN);
  const raw = await readFile(path, "utf8");
  const playtest = parsePlaytestExport(JSON.parse(raw));
  if (!playtest) throw new Error("試玩紀錄匯出格式不符");

  const result = simulateGrowth({ playtest, layout, observedJobCapMs, observedStopMs }, seed);
  console.log(
    `成長模擬（${result.runs} 次，每次 ${formatTime(result.durationMs)}，種子 ${seed}，實玩 ${formatTime(playtest.playTimeMs)}）`,
  );
  console.table(milestones(result));
  console.table(levels(result));
  if (observedJobCapMs !== undefined && playtest.jobLevel !== levelCurves.job.maxLevel) {
    console.log(
      `封頂時間比較採實玩 Job ${playtest.jobLevel} 與模擬 Job ${levelCurves.job.maxLevel}。`,
    );
  }
  console.log(
    "全體分位數將未達成列在已達成之後。實玩百分位計入較早達成者與一半的同時達成者，等級也採同樣的並列計法。",
  );
  const layoutLabel = layout === "current" ? "目前獵場配置" : "v1 原始獵場配置";
  console.log(`各輪固定擊殺時間與怪物組成，依${layoutLabel}歸屬獵場。`);
  const clock = result.calibrationClock;
  if (clock.stopMs !== playtest.playTimeMs || clock.scale !== 1) {
    console.log(`校正停止時間 ${formatTime(clock.stopMs)}。`);
    if (clock.scale !== 1) {
      console.log("停止時間與首達時間按比例對齊模擬時限，實玩欄保留紀錄的時間。");
    }
  }
  console.log(
    "模擬在擊殺時拾取掉落，回城時用開局裝備中的武器嘗試首精煉，並將匯出的結束等級與模擬時限的結束等級相比。",
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
