import {
  expectedBasicAttackDamage,
  expectedBasicAttackPacing,
  monsterBasicAttacker,
  monsterBasicDefender,
  playerBasicAttacker,
  playerBasicDefender,
} from "./basic-combat";
import {
  allocateStats,
  type Character,
  canSit,
  changeEquipment,
  characterAttackIntervalMs,
  createCharacter,
  gainHuntReward,
  gainLoot,
  learnBasicSkill,
  levelCurves,
  useRedPotion,
} from "./character";
import { damageFor } from "./damage";
import { reviveAtSavePoint } from "./death";
import { quantiles } from "./growth-sim";
import type { SpawnZone } from "./hunting-ground";
import { ironGuardTrialDurationMs, ironGuardTrialGround } from "./iron-guard-trial";
import { materialCatalog, redPotion, straightSword } from "./items";
import {
  eastBees,
  type MonsterDefinition,
  meadow,
  northeastRats,
  northwestRats,
  type Point,
  southeastBees,
  southeastRats,
  southwestRats,
} from "./meadow";
import { dropRateScale, rollMonsterLoot } from "./monster-loot";
import { monsterThinkIntervalMs } from "./monster-skills";
import { naturalHealthRecovery } from "./natural-recovery";
import {
  advanceFirstAid,
  advanceIronGuardTrial,
  ironGuardTrainerId,
  ironGuardTrialId,
  medicId,
} from "./quests";
import { type Rng, seededRng } from "./rng";
import { statCap } from "./stats";
import { settleTownTransaction } from "./town-transaction";

const minuteMs = 60_000;
const defaultDurationMs = 70 * minuteMs;
const defaultRuns = 2_000;
const maxEncounters = 2_000;

type AttackPacing = ReturnType<typeof expectedBasicAttackPacing>;

interface NoviceGrowthParameters {
  readonly durationMs?: number;
  readonly runs?: number;
  readonly promotion?: boolean;
}

function spendNovicePoints(character: Character): Character {
  let next = character;
  for (;;) {
    const { dex, str, agi } = next.stats;
    const stat = dex < 9 ? "dex" : str <= agi ? "str" : "agi";
    if (next.stats[stat] === statCap) return next;
    const allocated = allocateStats(next, { ...next.stats, [stat]: next.stats[stat] + 1 });
    if (allocated === next) return next;
    next = allocated;
  }
}

// Meadow perimeter, with a short loop between the two west-side rat zones.
const loop: readonly SpawnZone[] = [
  northwestRats,
  northeastRats,
  eastBees,
  southeastBees,
  southeastRats,
  southwestRats,
];
const westLoop: readonly SpawnZone[] = [northwestRats, southwestRats];

function center(zone: SpawnZone): Point {
  return { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
}

function distance(from: Point, to: Point): number {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

function travelMs(from: SpawnZone | null, to: SpawnZone): number {
  const start = from ? center(from) : meadow.arrival;
  const end = center(to);
  // Walk around the east wall between the two bee zones.
  const betweenBees =
    (from === eastBees && to === southeastBees) || (from === southeastBees && to === eastBees);
  const eastTurn = { x: center(southeastBees).x, y: center(eastBees).y };
  const pixels = betweenBees
    ? distance(start, eastTurn) + distance(eastTurn, end)
    : distance(start, end);
  return (pixels / meadow.playerMovementSpeed) * 1000;
}

const perimeterLegs = loop.slice(1).map((zone, index) => travelMs(loop[index] ?? null, zone));

function returnTravelMs(from: SpawnZone | null): number {
  if (!from) return 0;
  const start = loop.indexOf(from);
  const across = (fromIndex: number, toIndex: number) =>
    perimeterLegs.slice(fromIndex, toIndex).reduce((total, legMs) => total + legMs, 0);
  return Math.min(
    across(0, start) + travelMs(null, northwestRats),
    across(start, perimeterLegs.length) + travelMs(null, southwestRats),
  );
}

function fight(
  character: Character,
  monster: MonsterDefinition,
  kitingRate: number,
  rounds: Map<string, AttackPacing>,
) {
  const attacker = playerBasicAttacker(character);
  const key = JSON.stringify([monster.id, attacker]);
  let pacing = rounds.get(key);
  if (!pacing) {
    pacing = expectedBasicAttackPacing(attacker, monsterBasicDefender(monster), monster.health);
    rounds.set(key, pacing);
  }
  const { attempts, provocationChance, attemptsAfterProvocation } = pacing;
  if (!Number.isFinite(attempts)) return { durationMs: Infinity, incomingDamage: 0 };

  // The first swing is immediate. Each subsequent attempt waits for an ASPD interval.
  const intervalMs = characterAttackIntervalMs(character);
  const durationMs = Math.max(0, attempts - 1) * intervalMs;
  // A passive monster starts retaliating only after a nonlethal hit.
  const timeAfterProvocation = attemptsAfterProvocation * intervalMs;
  const monsterAttacks =
    provocationChance * Math.ceil(timeAfterProvocation / monster.attackIntervalMs);
  const basicDamage =
    monsterAttacks *
    expectedBasicAttackDamage(monsterBasicAttacker(monster), playerBasicDefender(character, 1));
  const skill = monster.attackPattern;
  if (
    skill.type !== "dash" ||
    skill.trigger.condition.type !== "chasing" ||
    provocationChance === 0
  ) {
    return { durationMs, incomingDamage: basicDamage };
  }

  // A bee only dashes while pursuing a provocation. A brief kite permits at most one proc.
  const kiteMs = Math.min(800, timeAfterProvocation, skill.trigger.cooldownMs);
  const tries = Math.floor(kiteMs / monsterThinkIntervalMs);
  const expectedDashes =
    provocationChance * kitingRate * (1 - (1 - skill.trigger.chancePerThousand / 1000) ** tries);
  return {
    durationMs:
      durationMs +
      kiteMs * provocationChance * kitingRate +
      expectedDashes * (skill.windupMs + skill.durationMs),
    incomingDamage:
      basicDamage +
      expectedDashes *
        0.35 *
        damageFor(monster.attackRange.max, skill.multiplier, character.defense),
  };
}

function visitTown(character: Character, rng: Rng): Character {
  let next = character;
  for (const material of materialCatalog) {
    const quantity = next.inventory.materials[material.id];
    if (quantity) {
      next = settleTownTransaction(
        next,
        { type: "sell-item", itemId: material.id, quantity },
        rng,
      ).character;
    }
  }
  const quantity = Math.max(
    0,
    redPotion.initialCount - (next.inventory.consumables[redPotion.id] ?? 0),
  );
  const affordable = Math.min(quantity, Math.floor(next.money / redPotion.purchasePrice));
  if (affordable > 0) {
    next = settleTownTransaction(
      next,
      { type: "buy-red-potion", quantity: affordable },
      rng,
    ).character;
  }
  return next;
}

function countProjectedCards(
  kills: ReadonlyMap<MonsterDefinition, number>,
  elapsedMs: number,
  rng: Rng,
) {
  let cards = 0;
  for (const [monster, count] of kills) {
    const attempts = Math.round(count * ((8 * 60 * minuteMs) / elapsedMs));
    for (const { item, chancePerTenThousand, quantity = 1 } of monster.drops.entries) {
      if (item.category !== "card" || chancePerTenThousand === 0) continue;
      const logMiss = Math.log1p(-chancePerTenThousand / dropRateScale);
      let trial = 0;
      // Geometric gaps sample the same Bernoulli sequence without visiting every miss.
      for (;;) {
        trial += 1 + Math.floor(Math.log1p(-rng.next()) / logMiss);
        if (trial > attempts) break;
        cards += quantity;
      }
    }
  }
  return cards;
}

// A first-time route includes reading the instructor, supplies and one practice attempt.
// Time spent learning the controls is a scenario assumption, reported separately from combat.
function simulatePromotionTrial(
  character: Character,
  rng: Rng,
  kitingRate: number,
  rounds: Map<string, AttackPacing>,
) {
  const preparationMs = (140 + rng.next() * 100) * 1000;
  const practiceMs = (185 + rng.next() * 100) * 1000;
  let arenaMs = 0;
  let health = character.maxHealth;
  let supplies = character;
  for (const opponent of ironGuardTrialGround.spawnZones.flatMap((zone) =>
    Array.from({ length: zone.count }, () => zone.kind),
  )) {
    const encounter = fight(supplies, opponent, kitingRate, rounds);
    arenaMs += encounter.durationMs + (12 + 18 * rng.next()) * 1000;
    health -= encounter.incomingDamage;
    if (health <= 0) break;
    if (health < character.maxHealth / 2) {
      const used = useRedPotion(supplies);
      if (used !== supplies) {
        supplies = used;
        health = Math.min(character.maxHealth, health + redPotion.healing);
        arenaMs += redPotion.useIntervalMs;
      }
    }
  }
  return {
    durationMs: preparationMs + practiceMs + arenaMs,
    cleared: health > 0 && arenaMs < ironGuardTrialDurationMs,
  };
}

function noviceTrial(
  durationMs: number,
  rng: Rng,
  rounds: Map<string, AttackPacing>,
  promotion: boolean,
) {
  const attention = rng.next();
  const pace = 0.75 + attention * 0.5;
  const travelFactor = 1 + attention * 0.175;
  const westOnly = rng.next() < 0.25;
  const reverse = rng.next() < 0.5;
  const kitingRate = 0.1 + rng.next() * 0.4;
  const restockKills = 30 + Math.floor(rng.next() * 16);
  let time = (20 + rng.next() * 30) * 1000;
  let character = spendNovicePoints(createCharacter());
  let firstAid: number | null = null;
  let promotedAt: number | null = null;
  let trialStart: number | null = null;
  if (promotion) {
    character = advanceFirstAid(character, { type: "talk", npc: medicId }).character;
    // First visit to the medic includes reading the quest and finding the journal.
    time += (35 + rng.next() * 40) * 1000;
  }
  let health = character.maxHealth;
  let deaths = 0;
  let killsSinceTown = 0;
  let killCount = 0;
  let firstBaseLevelUp = null;
  let job10 = null;
  const kills = new Map<MonsterDefinition, number>();
  let route = reverse ? [...westLoop].reverse() : westLoop;
  let zoneIndex = 0;
  let spawnIndex = 0;
  let from: SpawnZone | null = null;
  const readyAt = new Map<SpawnZone, number[]>();
  const recoverWhileStanding = (elapsedMs: number) => {
    const { intervalMs, perTick } = naturalHealthRecovery(character, false);
    health = Math.min(character.maxHealth, health + (elapsedMs / intervalMs) * perTick);
  };

  const returnToTown = (reviving: boolean) => {
    time += returnTravelMs(reviving ? null : from) * travelFactor + (25 + rng.next() * 30) * 1000;
    character = visitTown(character, rng);
    if (
      promotion &&
      character.baseLevel >= straightSword.requiredBaseLevel &&
      !character.inventory.equipment.some((item) => item.kindId === straightSword.id)
    ) {
      const id = character.nextEquipmentId;
      const purchase = settleTownTransaction(
        character,
        { type: "buy-equipment", kindId: straightSword.id },
        rng,
      );
      character = changeEquipment(purchase.character, id, "equip");
    }
    health = reviving ? reviveAtSavePoint(character, 0).health : character.maxHealth;
    killsSinceTown = 0;
    from = null;
    zoneIndex = 0;
    spawnIndex = 0;
    readyAt.clear();
    const nextRoute = westOnly || character.jobLevel < 4 ? westLoop : loop;
    route = reverse ? [...nextRoute].reverse() : nextRoute;
  };

  for (let attempt = 0; attempt < maxEncounters && time < durationMs; attempt += 1) {
    const zone = route[zoneIndex];
    if (!zone) break;
    const monster = zone.kind;
    const arrivals = readyAt.get(zone) ?? [];
    const searchMs = (1300 + rng.next() * 2600) * pace;
    const movingMs = zone === from ? 0 : travelMs(from, zone) * travelFactor;
    const remainingSpawnMs = Math.max(0, (arrivals[spawnIndex] ?? 0) - time - movingMs - searchMs);
    const approachMs = movingMs + searchMs + remainingSpawnMs;
    time += approachMs;
    recoverWhileStanding(approachMs);
    from = zone;

    const { durationMs: battleMs, incomingDamage } = fight(character, monster, kitingRate, rounds);
    if (health - incomingDamage < character.maxHealth * 0.25) {
      const used = useRedPotion(character);
      if (used !== character) {
        character = used;
        health = Math.min(character.maxHealth, health + redPotion.healing);
        time += redPotion.useIntervalMs;
      } else if (canSit(character)) {
        const healTo = Math.min(character.maxHealth, character.maxHealth * 0.65 + incomingDamage);
        const { intervalMs, perTick } = naturalHealthRecovery(character, true);
        time += Math.ceil(Math.max(0, healTo - health) / perTick) * intervalMs + 1000;
        health = Math.max(health, healTo);
      } else if (killsSinceTown > 0) {
        returnToTown(false);
        continue;
      }
    }

    time += battleMs;
    if (time > durationMs) break;
    health -= incomingDamage;
    if (health <= 0) {
      deaths += 1;
      returnToTown(true);
      continue;
    }

    const defeatedAt = time;
    const previousBaseLevel = character.baseLevel;
    character = gainHuntReward(character, monster.reward);
    kills.set(monster, (kills.get(monster) ?? 0) + 1);
    killCount += 1;
    if (character.baseLevel > previousBaseLevel) firstBaseLevelUp ??= time;
    if (character.jobLevel === levelCurves.job.maxLevel) {
      job10 = time;
      if (promotion) {
        returnToTown(false);
        character = learnBasicSkill(character, 9);
        character = advanceIronGuardTrial(character, {
          type: "talk",
          npc: ironGuardTrainerId,
        }).character;
        trialStart = time;
        const attempt = simulatePromotionTrial(character, rng, kitingRate, rounds);
        time += attempt.durationMs;
        if (attempt.cleared && time <= durationMs) {
          character = advanceIronGuardTrial(character, {
            type: "clear",
            trialId: ironGuardTrialId,
          }).character;
          if (character.job === "iron-guard") promotedAt = time;
        }
      }
      break;
    }

    for (const item of rollMonsterLoot(monster, () => rng.next())) {
      character = gainLoot(character, item);
    }
    time += 650 * pace; // Pick up and move on, after the kill itself.
    if (character.baseLevel > previousBaseLevel) {
      character = spendNovicePoints(character);
      time += (1500 + rng.next() * 2000) * (character.baseLevel - previousBaseLevel);
    }
    while (character.skills.basic < character.jobLevel - 1) {
      const skilled = learnBasicSkill(character, character.skills.basic + 1);
      if (skilled === character) break;
      time += 2500 * pace;
      character = skilled;
    }

    if (promotion && firstAid === null) {
      character = advanceFirstAid(character, { type: "defeat", monsterId: monster.id }).character;
      if (
        character.quests.firstAid.status === "in-progress" &&
        character.quests.firstAid.step === "turn-in"
      ) {
        returnToTown(false);
        const handIn = advanceFirstAid(character, {
          type: "turn-in-item",
          npc: medicId,
          itemId: redPotion.id,
        });
        character = handIn.character;
        if (handIn.outcome === "completed") firstAid = time;
        continue;
      }
    }
    arrivals[spawnIndex] = defeatedAt + (zone.respawnDelayMs ?? meadow.respawn.delayMs);
    readyAt.set(zone, arrivals);
    spawnIndex += 1;
    if (spawnIndex === zone.count) {
      // Visit each slot once; the next zone is beyond the respawn clearance distance.
      spawnIndex = 0;
      zoneIndex = (zoneIndex + 1) % route.length;
    }
    killsSinceTown += 1;
    if (killsSinceTown >= restockKills) returnToTown(false);
  }

  return {
    job10,
    firstBaseLevelUp,
    firstAid,
    promotedAt,
    trialMs: promotedAt !== null && trialStart !== null ? promotedAt - trialStart : null,
    baseLevel: character.baseLevel,
    deaths,
    killCount,
    cardsAtEightHours: job10 === null ? null : countProjectedCards(kills, job10, rng),
  };
}

function distribution(samples: readonly (number | null)[]) {
  const reached = samples.filter((sample) => sample !== null).sort((a, b) => a - b);
  return { ...quantiles(reached, samples.length), reachedRate: reached.length / samples.length };
}

export function simulateNoviceGrowth(
  { durationMs = defaultDurationMs, runs = defaultRuns, promotion = false }: NoviceGrowthParameters,
  seed: number,
) {
  if (
    !Number.isSafeInteger(runs) ||
    runs < 1 ||
    runs > 5_000 ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    !Number.isSafeInteger(seed)
  ) {
    throw new RangeError("初心者模擬需要 1–5000 次、正數遊玩時間與整數種子");
  }

  const rng = seededRng(seed);
  const rounds = new Map<string, AttackPacing>();
  const trials = Array.from({ length: runs }, () =>
    noviceTrial(durationMs, seededRng(rng.next() * 2 ** 32), rounds, promotion),
  );
  const job10 = distribution(trials.map((trial) => trial.job10));
  const promoted = distribution(trials.map((trial) => trial.promotedAt));
  const withinTimeTarget = ({ p10, p50, p90 }: typeof job10) =>
    p10 !== null &&
    p50 !== null &&
    p90 !== null &&
    p50 >= 30 * minuteMs &&
    p50 <= 45 * minuteMs &&
    p10 >= 0.7 * p50 &&
    p90 <= 1.3 * p50;
  return {
    runs,
    durationMs,
    job10: { ...job10, withinTarget: withinTimeTarget(job10) },
    promotion: { ...promoted, withinTarget: withinTimeTarget(promoted) },
    firstAid: distribution(trials.map((trial) => trial.firstAid)),
    trialMs: distribution(trials.map((trial) => trial.trialMs)),
    firstBaseLevelUp: distribution(trials.map((trial) => trial.firstBaseLevelUp)),
    baseLevel: distribution(trials.map((trial) => trial.baseLevel)),
    deaths: distribution(trials.map((trial) => trial.deaths)),
    kills: distribution(trials.map((trial) => trial.killCount)),
    cardsAtEightHours: distribution(trials.map((trial) => trial.cardsAtEightHours)),
  };
}
