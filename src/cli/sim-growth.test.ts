import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { grassRat, meadow } from "../domain/meadow";
import { createPlaytestRecord } from "../domain/playtest";
import { sunkenTemple, templeGatekeeper } from "../domain/temple";

test("prints the reproducible 30-minute model and human endpoint levels from an export", () => {
  const directory = mkdtempSync(join(tmpdir(), "fakero-growth-"));
  try {
    const path = join(directory, "playtest.json");
    const record = createPlaytestRecord({ baseLevel: 2, jobLevel: 1 });
    const exported = {
      ...record,
      playTimeMs: 1_800_400,
      firsts: { ...record.firsts, firstBaseLevelUp: 1_800_100 },
      kills: { ...record.kills, [grassRat.id]: 6 },
      groundPlayTimeMs: { ...record.groundPlayTimeMs, [meadow.id]: 1_800_100 },
    };
    writeFileSync(path, JSON.stringify(exported));
    const result = spawnSync("bun", ["run", "sim:growth", path], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("2000 次");
    expect(result.stdout).toContain("種子 42");
    expect(result.stdout).toContain("實玩 30:00.400");
    expect(result.stdout).toContain("首件洞裝");
    expect(result.stdout).toContain("Job 封頂");
    expect(result.stdout).toMatch(/Base.*第 50\.0 百分位/);
    expect(result.stdout).toMatch(/首升級.*30:00\.100（第 50\.0 百分位）/);

    writeFileSync(path, JSON.stringify({ ...exported, playTimeMs: 1_805_400 }));
    const delayed = spawnSync(
      "bun",
      ["run", "sim:growth", path, "--stop-ms", "1800000", "--layout", "current"],
      { encoding: "utf8" },
    );
    expect(delayed.status).toBe(0);
    expect(delayed.stdout).toContain("實玩 30:05.400");
    expect(delayed.stdout).toContain("校正停止時間 30:00.100");
    expect(delayed.stdout).toContain("目前獵場配置");
    expect(delayed.stdout).toMatch(/Base.*第 50\.0 百分位/);

    const precise = spawnSync("bun", ["run", "sim:growth", path, "--stop-ms", "1800100"], {
      encoding: "utf8",
    });
    expect(precise.status).toBe(0);
    expect(precise.stdout).toMatch(/Base.*第 50\.0 百分位/);

    const tooEarly = spawnSync("bun", ["run", "sim:growth", path, "--stop-ms", "1799000"], {
      encoding: "utf8",
    });
    expect(tooEarly.status).toBe(1);
    expect(tooEarly.stderr).toContain("停止時間");

    writeFileSync(path, "{}");
    const invalid = spawnSync("bun", ["run", "sim:growth", path], { encoding: "utf8" });
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain("格式不符");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("ranks a manually observed Job cap and validates the supplied time", () => {
  const directory = mkdtempSync(join(tmpdir(), "fakero-growth-"));
  try {
    const path = join(directory, "playtest.json");
    const record = createPlaytestRecord({ baseLevel: 5, jobLevel: 10 });
    writeFileSync(
      path,
      JSON.stringify({
        ...record,
        playTimeMs: 1_800_000,
        kills: { ...record.kills, [templeGatekeeper.id]: 76 },
        groundPlayTimeMs: { ...record.groundPlayTimeMs, [sunkenTemple.id]: 1_800_000 },
      }),
    );
    const run = (ms: string) =>
      spawnSync("bun", ["run", "sim:growth", path, "--job-cap-ms", ms], { encoding: "utf8" });
    const result = run("900000");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Job 封頂.*15:00\.000（第 50\.0 百分位）/);
    for (const invalidTime of ["1800001", "1575000junk"]) {
      const invalid = run(invalidTime);
      expect(invalid.status).toBe(1);
      expect(invalid.stderr).toContain("封頂時間");
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("runs the novice Job 10 report without a playtest export", () => {
  const result = spawnSync(
    "bun",
    ["run", "sim:growth", "--novice", "--runs", "100", "--seed", "170"],
    {
      encoding: "utf8",
    },
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("100 次");
  expect(result.stdout).toContain("種子 170");
  expect(result.stdout).toContain("全體 P10 / P50 / P90");
  expect(result.stdout).toMatch(/Job 10 達成時間.*100\.0%.*\d+:\d+\.\d+/);
});

test("rejects mixing replay and novice inputs", () => {
  const result = spawnSync("bun", ["run", "sim:growth", "--novice", "--layout", "current"], {
    encoding: "utf8",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("--novice");
});
