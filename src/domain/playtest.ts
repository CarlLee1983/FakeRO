import { type Character, levelCurves } from "./character";
import { type DropItem, equipmentCatalog } from "./items";
import { grassRat, type Id, type MonsterDefinition, meadow, thornBee } from "./meadow";
import { abandonedMine, caveBat, mineBeetle } from "./mine";
import { sunkenTemple, templeGatekeeper, templePriest, tideGuard } from "./temple";

type MonsterId = Id<"monster">;
type HuntingGroundId = Id<"hunting-ground">;

// A v1 export contains global kill totals. Its original monster homes define
// calibration even when a balance change moves or removes a live spawn.
// A re-test with relocated spawns selects the current layout explicitly.
// A monster present in multiple visited grounds needs per-ground kill records.
export const playtestCalibrationV1: readonly {
  readonly ground: { readonly id: HuntingGroundId; readonly name: string };
  readonly monsters: readonly MonsterDefinition[];
}[] = [
  { ground: meadow, monsters: [grassRat, thornBee] },
  { ground: abandonedMine, monsters: [caveBat, mineBeetle] },
  { ground: sunkenTemple, monsters: [tideGuard, templePriest, templeGatekeeper] },
];

export const playtestMonsterIds: readonly MonsterId[] = playtestCalibrationV1.flatMap(
  ({ monsters }) => monsters.map(({ id }) => id),
);
export const playtestGroundIds: readonly HuntingGroundId[] = playtestCalibrationV1.map(
  ({ ground }) => ground.id,
);

export interface PlaytestExport {
  readonly version: 1;
  readonly playTimeMs: number;
  readonly baseLevel: number;
  readonly jobLevel: number;
  readonly firsts: {
    readonly firstStatAllocation: number | null;
    readonly firstBaseLevelUp: number | null;
    readonly firstJob10: number | null;
    readonly firstSocketedEquipment: number | null;
    readonly firstRefine: number | null;
    readonly firstCard: number | null;
  };
  readonly kills: Readonly<Record<MonsterId, number>>;
  readonly groundPlayTimeMs: Readonly<Record<HuntingGroundId, number>>;
  readonly townVisits: number;
}

type Levels = Pick<Character, "baseLevel" | "jobLevel">;

export function createPlaytestRecord({ baseLevel, jobLevel }: Levels): PlaytestExport {
  return {
    version: 1,
    playTimeMs: 0,
    baseLevel,
    jobLevel,
    firsts: {
      firstStatAllocation: null,
      firstBaseLevelUp: null,
      firstJob10: null,
      firstSocketedEquipment: null,
      firstRefine: null,
      firstCard: null,
    },
    kills: Object.fromEntries(playtestMonsterIds.map((id) => [id, 0])),
    groundPlayTimeMs: Object.fromEntries(playtestGroundIds.map((id) => [id, 0])),
    townVisits: 0,
  };
}

export function advancePlaytestTime(
  record: PlaytestExport,
  map: "town" | HuntingGroundId,
  elapsedMs: number,
): PlaytestExport {
  if (elapsedMs <= 0) return record;
  return {
    ...record,
    playTimeMs: record.playTimeMs + elapsedMs,
    groundPlayTimeMs:
      map === "town" || !playtestGroundIds.includes(map)
        ? record.groundPlayTimeMs
        : {
            ...record.groundPlayTimeMs,
            [map]: (record.groundPlayTimeMs[map] ?? 0) + elapsedMs,
          },
  };
}

function recordFirst(
  record: PlaytestExport,
  first: keyof PlaytestExport["firsts"],
): PlaytestExport {
  return record.firsts[first] === null
    ? { ...record, firsts: { ...record.firsts, [first]: record.playTimeMs } }
    : record;
}

export function syncPlaytestLevels(
  record: PlaytestExport,
  { baseLevel, jobLevel }: Levels,
): PlaytestExport {
  return record.baseLevel === baseLevel && record.jobLevel === jobLevel
    ? record
    : { ...record, baseLevel, jobLevel };
}

export function recordPlaytestKill(
  record: PlaytestExport,
  kind: MonsterId,
  before: Levels,
  after: Levels,
): PlaytestExport {
  const leveled =
    after.baseLevel > before.baseLevel ? recordFirst(record, "firstBaseLevelUp") : record;
  const jobCap = levelCurves.job.maxLevel;
  const reachedJob10 = before.jobLevel < jobCap && after.jobLevel === jobCap;
  const levels = syncPlaytestLevels(
    reachedJob10 ? recordFirst(leveled, "firstJob10") : leveled,
    after,
  );
  const kills = record.kills[kind];
  return kills === undefined
    ? levels
    : { ...levels, kills: { ...record.kills, [kind]: kills + 1 } };
}

export function isSocketedEquipmentDrop(item: DropItem): boolean {
  return (
    item.category === "equipment" &&
    equipmentCatalog.some(({ id, socketCount }) => id === item.id && socketCount > 0)
  );
}

export function recordPlaytestPickup(record: PlaytestExport, item: DropItem): PlaytestExport {
  if (item.category === "card") return recordFirst(record, "firstCard");
  return isSocketedEquipmentDrop(item) ? recordFirst(record, "firstSocketedEquipment") : record;
}

export function recordPlaytestStatAllocation(record: PlaytestExport): PlaytestExport {
  return recordFirst(record, "firstStatAllocation");
}

export function recordPlaytestRefine(record: PlaytestExport): PlaytestExport {
  return recordFirst(record, "firstRefine");
}

export function recordPlaytestTownVisit(record: PlaytestExport): PlaytestExport {
  return { ...record, townVisits: record.townVisits + 1 };
}
