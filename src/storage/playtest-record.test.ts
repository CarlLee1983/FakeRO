import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { saveCharacter } from "../domain/save-format";
import { createPlaytestStorage, parsePlaytestExport } from "./playtest-record";

const legacyExample = {
  version: 1 as const,
  playTimeMs: 1000,
  baseLevel: 2,
  jobLevel: 2,
  firsts: {
    firstBaseLevelUp: 465,
    firstSocketedEquipment: null,
    firstRefine: null,
    firstCard: null,
  },
  kills: {
    "grass-rat": 4,
    "thorn-bee": 8,
    "mine-beetle": 0,
    "cave-bat": 0,
    "tide-guard": 0,
    "temple-priest": 0,
    "temple-gatekeeper": 0,
  },
  groundPlayTimeMs: { "windmill-meadow": 500, "abandoned-mine": 0, "sunken-temple": 0 },
  townVisits: 1,
};

const example = {
  ...legacyExample,
  firsts: { ...legacyExample.firsts, firstStatAllocation: 750, firstJob10: null },
};

test("試玩紀錄會拒絕毀損 JSON，完整版本則可獨立存取", () => {
  let saved = "{";
  const storage = createPlaytestStorage(() => ({
    getItem: () => saved,
    setItem: (_key, value) => {
      saved = value;
    },
  }));
  const identity = { generation: 0, character: createCharacter() };
  expect(storage.load(identity)).toEqual({ status: "empty" });
  const record = parsePlaytestExport(example);
  expect(record).toEqual(example);
  if (!record) throw new Error("Valid example was rejected");
  expect(storage.write({ identity, record })).toBe(true);
  expect(storage.load(identity)).toEqual({ status: "loaded", record: example });
  expect(storage.write({ identity, record: { ...record, townVisits: -1 } })).toBe(false);
  expect(storage.load(identity)).toEqual({ status: "loaded", record: example });
});

test.each([
  ["未知版本", { ...example, version: 2 }],
  ["負擊殺數", { ...example, kills: { ...example.kills, "grass-rat": -1 } }],
  ["部分怪物缺值", { ...example, kills: { "grass-rat": 4 } }],
  ["未知怪物", { ...example, kills: { ...example.kills, "bogus-monster": 5 } }],
  ["保留的怪物鍵", { ...example, kills: { ...example.kills, ["__proto__"]: 1 } }],
  ["狩獵時間超過總時間", { ...example, playTimeMs: 499 }],
  ["首達時間超過總時間", { ...example, firsts: { ...example.firsts, firstCard: 1001 } }],
  ["遊玩時間型別不符", { ...example, playTimeMs: "1000" }],
])("試玩紀錄拒絕 %s", (_case, value) => {
  expect(parsePlaytestExport(value)).toBeNull();
});

test("先前預覽的完整 V1 紀錄可在原角色接續，換新角色後不會沿用", () => {
  const storage = createPlaytestStorage(() => ({
    getItem: () => JSON.stringify(legacyExample),
    setItem: () => {},
  }));
  const character = createCharacter();
  expect(storage.load({ generation: 0, character })).toEqual({
    status: "loaded",
    record: { ...example, firsts: { ...example.firsts, firstStatAllocation: null } },
  });
  expect(storage.load({ generation: 1, character })).toEqual({ status: "empty" });
});

test("僅相同的預設造型角色可接續舊存檔待確認的試玩紀錄", () => {
  const character = { ...createCharacter(), jobLevel: 3 };
  const { appearance: _appearance, ...oldSave } = saveCharacter(character);
  const characterKey = JSON.stringify(oldSave, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([left], [right]) => left.localeCompare(right)),
        )
      : value,
  );
  const pending = { generation: 2, characterKey, record: example };
  const storage = createPlaytestStorage(() => ({
    getItem: () => JSON.stringify({ confirmed: null, pending }),
    setItem: () => {},
  }));

  for (const basic of [0, 1]) {
    expect(
      storage.load({
        generation: 2,
        character: { ...character, skills: { ...character.skills, basic } },
      }),
    ).toEqual({ status: "loaded", record: example });
  }
  for (const identity of [
    { generation: 3, character },
    { generation: 2, character: { ...character, appearance: "female" } as const },
    { generation: 2, character: { ...character, money: 1 } },
  ]) {
    expect(storage.load(identity)).toEqual({ status: "empty" });
  }
});

test.each([
  { name: "同角色只學了基本技能", generation: 1, jobLevel: 10, basic: 1, firstJob10: 950 },
  { name: "Job 10 尚未存檔", generation: 1, jobLevel: 9, basic: 1, firstJob10: null },
  { name: "待確認的技能尚未存檔", generation: 1, jobLevel: 10, basic: 3, firstJob10: null },
  { name: "已換新角色", generation: 2, jobLevel: 10, basic: 1, firstJob10: null },
])("$name 時是否接續待確認的首達", ({ generation, jobLevel, basic, firstJob10 }) => {
  let saved: string | null = null;
  const storage = createPlaytestStorage(() => ({
    getItem: () => saved,
    setItem: (_key, value) => {
      saved = value;
    },
  }));
  const fresh = createCharacter();
  const character = { ...fresh, jobLevel, skills: { ...fresh.skills, basic: 2 } };
  const confirmed = { identity: { generation, character }, record: { ...example, jobLevel } };
  const pending = {
    identity: {
      generation: 1,
      character: { ...character, jobLevel: 10, skills: { ...character.skills, basic } },
    },
    record: { ...example, jobLevel: 10, firsts: { ...example.firsts, firstJob10: 950 } },
  };
  expect(storage.write(confirmed, pending)).toBe(true);
  expect(storage.load({ generation, character })).toMatchObject({
    status: "loaded",
    record: { firsts: { firstJob10 } },
  });
});
