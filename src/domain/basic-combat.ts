import {
  type Character,
  characterCombatStats,
  equippedCardEffects,
  equippedWeapon,
} from "./character";
import type { WeaponElement } from "./items";
import { type MonsterDefinition, monsterCombatStats } from "./meadow";
import type { Rng } from "./rng";
import { statusAtk, type WeaponType } from "./stats";

type Size = MonsterDefinition["size"];
type Element = MonsterDefinition["element"];
type ElementLevel = MonsterDefinition["elementLevel"];

interface Attack {
  readonly hit: number;
  readonly attackRange: { readonly min: number; readonly max: number };
}

type BasicAttacker = Attack &
  (
    | {
        readonly actor: "player";
        readonly critRate: number;
        readonly statusAttack: number;
        readonly weaponType: WeaponType;
        readonly element: WeaponElement;
        readonly fireDamageBonus?: number;
      }
    | { readonly actor: "monster" }
  );

interface Defense {
  readonly flee: number;
  readonly hardDef: number;
  readonly softDef: number;
}

type BasicDefender = Defense &
  (
    | { readonly actor: "player"; readonly perfectDodge: number; readonly attackers: number }
    | {
        readonly actor: "monster";
        readonly luk: number;
        readonly size: Size;
        readonly element: Element;
        readonly elementLevel: ElementLevel;
      }
  );

type BasicAttackResult =
  | { readonly type: "miss" }
  | { readonly type: "lucky" }
  | { readonly type: "hit" | "critical"; readonly damage: number };

export function playerBasicAttacker(character: Character): BasicAttacker {
  const weapon = equippedWeapon(character);
  const { dex, luk, str } = character.stats;
  const { hit, critRate } = characterCombatStats(character);
  const max = weapon?.kind.attack ?? 0;
  const min = weapon
    ? Math.min(max, Math.floor((dex * (80 + 20 * weapon.kind.weaponLevel)) / 100))
    : 0;
  return {
    actor: "player",
    hit,
    critRate,
    attackRange: { min, max },
    statusAttack: statusAtk(str, dex, luk) + (weapon?.item.refine ?? 0),
    weaponType: weapon?.kind.weaponType ?? "none",
    element: weapon?.kind.element ?? "neutral",
    fireDamageBonus: equippedCardEffects(character, "weapon").reduce(
      (total, effect) => total + (effect.type === "fire-damage" ? effect.percent : 0),
      0,
    ),
  };
}

export function playerBasicDefender(character: Character, attackers: number): BasicDefender {
  const { flee, hardDef, softDef, perfectDodge } = characterCombatStats(character);
  return { actor: "player", flee, hardDef, softDef, perfectDodge, attackers };
}

export function monsterBasicAttacker(monster: MonsterDefinition): BasicAttacker {
  return {
    actor: "monster",
    hit: monsterCombatStats(monster).hit,
    attackRange: monster.attackRange,
  };
}

export function monsterBasicDefender(monster: MonsterDefinition): BasicDefender {
  const { flee, softDef } = monsterCombatStats(monster);
  const { size, hardDef, element, elementLevel } = monster;
  return {
    actor: "monster",
    flee,
    hardDef,
    softDef,
    luk: monster.stats.luk,
    size,
    element,
    elementLevel,
  };
}

const sizePercent: Readonly<Record<WeaponType, Readonly<Record<Size, number>>>> = {
  none: { small: 100, medium: 100, large: 100 },
  dagger: { small: 100, medium: 75, large: 50 },
  "one-hand-sword": { small: 75, medium: 100, large: 75 },
};

// Pre-renewal values for the weapon elements currently available in the game.
const waterPercent: Readonly<Record<Element, readonly [number, number, number, number]>> = {
  neutral: [100, 100, 100, 100],
  water: [25, 0, 0, 0],
  earth: [100, 100, 100, 100],
  fire: [150, 175, 200, 200],
  wind: [50, 25, 0, 0],
  poison: [100, 100, 100, 75],
  holy: [75, 50, 25, 0],
  dark: [100, 75, 50, 25],
  ghost: [100, 100, 100, 100],
  undead: [100, 100, 125, 150],
};

function elementPercent(attack: WeaponElement, defense: Element, level: ElementLevel): number {
  if (attack === "water") return waterPercent[defense][level - 1] ?? 0;
  if (defense === "ghost") return level <= 2 ? 25 : 0;
  return 100;
}

export function hitRate(hit: number, flee: number): number {
  return Math.max(5, Math.min(100, 80 + hit - flee));
}

export function surroundedDefense(defense: Defense, attackers: number): Defense {
  const extra = attackers - 2;
  if (extra <= 0) return defense;
  const defenseRate = Math.max(0, 100 - extra * 5);
  return {
    flee: Math.max(1, Math.floor((defense.flee * (100 - extra * 10)) / 100)),
    hardDef: Math.floor((defense.hardDef * defenseRate) / 100),
    softDef: Math.floor((defense.softDef * defenseRate) / 100),
  };
}

function criticalRate(attacker: BasicAttacker, defender: BasicDefender): number {
  return attacker.actor === "player" && defender.actor === "monster"
    ? Math.max(0, Math.min(100, attacker.critRate - defender.luk / 5))
    : 0;
}

function basicDefense(defender: BasicDefender): Defense {
  return defender.actor === "player" ? surroundedDefense(defender, defender.attackers) : defender;
}

function basicDamage(
  attacker: BasicAttacker,
  defender: BasicDefender,
  defense: Defense,
  weaponAttack: number,
  critical: boolean,
): number {
  const size =
    attacker.actor === "player" && defender.actor === "monster"
      ? sizePercent[attacker.weaponType][defender.size]
      : 100;
  const status = attacker.actor === "player" ? attacker.statusAttack : 0;
  const attack = Math.floor((weaponAttack * size) / 100) + status;
  const defended = critical
    ? attack
    : Math.floor((attack * Math.max(0, 100 - defense.hardDef)) / 100) - defense.softDef;
  const element =
    attacker.actor === "player" && defender.actor === "monster"
      ? elementPercent(attacker.element, defender.element, defender.elementLevel)
      : 100;
  const bonus =
    attacker.actor === "player" && defender.actor === "monster" && defender.element === "fire"
      ? (attacker.fireDamageBonus ?? 0)
      : 0;
  return element === 0 ? 0 : Math.max(1, Math.floor((defended * element * (100 + bonus)) / 10_000));
}

export function rollBasicAttack(
  attacker: BasicAttacker,
  defender: BasicDefender,
  rng: Rng,
): BasicAttackResult {
  if (defender.actor === "player" && rng.next() * 100 < defender.perfectDodge) {
    return { type: "lucky" };
  }
  const critical =
    attacker.actor === "player" &&
    defender.actor === "monster" &&
    rng.next() * 100 < criticalRate(attacker, defender);
  const defense = basicDefense(defender);
  if (!critical && rng.next() * 100 >= hitRate(attacker.hit, defense.flee)) return { type: "miss" };

  const { min, max } = attacker.attackRange;
  const weaponAttack =
    critical || min === max ? max : min + Math.floor(rng.next() * (max - min + 1));
  return {
    type: critical ? "critical" : "hit",
    damage: basicDamage(attacker, defender, defense, weaponAttack, critical),
  };
}

function basicDamageDistribution(attacker: BasicAttacker, defender: BasicDefender) {
  const defense = basicDefense(defender);
  const { min, max } = attacker.attackRange;
  const critical = criticalRate(attacker, defender) / 100;
  const lucky = defender.actor === "player" ? defender.perfectDodge / 100 : 0;
  const criticalHit = (1 - lucky) * critical;
  const normalHit = (1 - lucky) * (1 - critical) * (hitRate(attacker.hit, defense.flee) / 100);
  const normalRoll = normalHit / (max - min + 1);
  const damages = new Map<number, number>();
  const add = (damage: number, chance: number) => {
    if (damage > 0 && chance > 0) damages.set(damage, (damages.get(damage) ?? 0) + chance);
  };
  for (let roll = min; roll <= max; roll += 1) {
    add(basicDamage(attacker, defender, defense, roll, false), normalRoll);
  }
  add(basicDamage(attacker, defender, defense, max, true), criticalHit);
  return damages;
}

/** Mean HP lost per swing. Zero-damage outcomes contribute nothing. */
export function expectedBasicAttackDamage(
  attacker: BasicAttacker,
  defender: BasicDefender,
): number {
  let expected = 0;
  for (const [damage, chance] of basicDamageDistribution(attacker, defender)) {
    expected += damage * chance;
  }
  return expected;
}

export function expectedBasicAttacksToDefeat(
  attacker: BasicAttacker,
  defender: BasicDefender,
  health: number,
): number {
  if (health <= 0) return 0;
  const damages = basicDamageDistribution(attacker, defender);
  const progress = [...damages.values()].reduce((sum, chance) => sum + chance, 0);
  if (progress === 0) return Infinity;

  // E(h) = (1 + Σ P(d)E(h − d)) / P(progress). A zero-damage swing retries at the same HP.
  const attempts = [0];
  let expected = 0;
  for (let hp = 1; hp <= Math.ceil(health); hp += 1) {
    let remaining = 1;
    for (const [damage, chance] of damages) {
      remaining += chance * (attempts[hp - damage] ?? 0);
    }
    expected = remaining / progress;
    attempts.push(expected);
  }
  return expected;
}
