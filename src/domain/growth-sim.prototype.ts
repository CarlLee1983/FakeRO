// PROTOTYPE — throwaway growth simulation for #66. Not production code; lives only on prototype/66-growth-sim.
// Run: bun src/domain/growth-sim.prototype.ts
// ASSUMED parameters (to be decided with the user) are in ASSUME below.
import { createCharacter, gainHuntReward, gainLoot, type Character } from "./character";
import { huntingGrounds } from "./hunting-grounds";
import { refinementStepFor } from "./town-transaction";
import type { MonsterDefinition } from "./meadow";

const ASSUME = {
  runs: 2000,
  sessionMs: 30 * 60_000,
  // seconds per kill including walking to the next target
  killSeconds: { 草鼠: 7, 刺蜂: 10, 穴蝠: 9, 礦甲蟲: 14, 潮衛: 16, 祭司: 12 } as Record<string, number>,
  skip: new Set(["守門者"]),
  // route: move to the next ground once Base reaches its recommendedLevel
  townEveryMs: 5 * 60_000,
  townCostMs: 45_000,
};

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Firsts = { 首升級?: number; 首件洞裝?: number; 首精煉?: number; 首卡?: number };
const keys: (keyof Firsts)[] = ["首升級", "首件洞裝", "首精煉", "首卡"];

function pickGround(c: Character) {
  return [...huntingGrounds].reverse().find((g) => c.baseLevel >= (g.recommendedLevel ?? 1))!;
}
function pickMonster(ground: (typeof huntingGrounds)[number], rnd: () => number): MonsterDefinition {
  const pool = ground.spawnZones.filter((z) => !ASSUME.skip.has(z.kind.name));
  const total = pool.reduce((s, z) => s + z.count, 0);
  let r = rnd() * total;
  for (const z of pool) { r -= z.count; if (r < 0) return z.kind; }
  return pool[0]!.kind;
}
const ores = (c: Character) => Object.entries(c.inventory.materials).find(([id]) => id === "ore")?.[1] ?? 0;

function runOnce(seed: number, scale: number) {
  const rnd = mulberry32(seed);
  let c = createCharacter();
  let t = 0, nextTown = ASSUME.townEveryMs;
  const f: Firsts = {};
  const visits: Record<string, number> = {};
  while (t < ASSUME.sessionMs) {
    if (t >= nextTown) {
      t += ASSUME.townCostMs; nextTown = t + ASSUME.townEveryMs;
      const step = refinementStepFor(0);
      if (f.首精煉 === undefined && step && ores(c) >= step.ores && c.money >= step.money && t <= ASSUME.sessionMs) f.首精煉 = t;
      continue;
    }
    const ground = pickGround(c);
    const m = pickMonster(ground, rnd);
    const dt = (ASSUME.killSeconds[m.name] ?? 15) * 1000 * scale;
    t += dt; if (t > ASSUME.sessionMs) break;
    visits[ground.name] = (visits[ground.name] ?? 0) + dt;
    const before = c.baseLevel;
    c = gainHuntReward(c, m.reward);
    if (f.首升級 === undefined && c.baseLevel > before) f.首升級 = t;
    for (const { item, chance, quantity = 1 } of m.drops.entries) {
      if (chance === 1 || rnd() < chance) {
        for (let i = 0; i < quantity; i++) c = gainLoot(c, item);
        if (item.category === "card" && f.首卡 === undefined) f.首卡 = t;
        if (item.category === "equipment" && f.首件洞裝 === undefined && "socketCount" in item && (item as { socketCount: number }).socketCount > 0) f.首件洞裝 = t;
      }
    }
  }
  return { f, base: c.baseLevel, job: c.jobLevel, visits };
}

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const pct = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;

for (const [label, scale] of [["基準擊殺節奏", 1], ["慢 1.5 倍", 1.5]] as const) {
  const res = Array.from({ length: ASSUME.runs }, (_, i) => runOnce(i + 1, scale));
  console.log(`\n== ${label}（${ASSUME.runs} 次，30 分鐘）==`);
  console.log("首達      達成率   P10    P50    P90");
  for (const k of keys) {
    const xs = res.map((r) => r.f[k]).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
    const rate = ((xs.length / res.length) * 100).toFixed(0).padStart(4);
    console.log(`${k.padEnd(6, "　")} ${rate}%  ${xs.length ? [0.1, 0.5, 0.9].map((p) => mmss(pct(xs, p)).padStart(6)).join(" ") : "  —"}`);
  }
  const bases = res.map((r) => r.base).sort((a, b) => a - b);
  const jobs = res.map((r) => r.job).sort((a, b) => a - b);
  console.log(`結束 Base P10/P50/P90: ${pct(bases, 0.1)}/${pct(bases, 0.5)}/${pct(bases, 0.9)}　Job: ${pct(jobs, 0.1)}/${pct(jobs, 0.5)}/${pct(jobs, 0.9)}`);
  const v = res[0]!.visits;
  console.log("第 1 次的獵場停留:", Object.entries(v).map(([k, ms]) => `${k} ${mmss(ms)}`).join("、"));
}
