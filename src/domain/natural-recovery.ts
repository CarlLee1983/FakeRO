import { type Character, characterCardBonuses } from "./character";
import type { HuntState } from "./hunt";

function recover(value: number, cap: number, elapsed: number, interval: number, perTick: number) {
  const restored = Math.min(cap, value + Math.floor(elapsed / interval) * perTick);
  return { value: restored, elapsed: restored < cap ? elapsed % interval : 0 };
}

export function naturalHealthRecovery(character: Character, sitting: boolean) {
  const { maxHealth, stats } = character;
  return {
    intervalMs: sitting ? 3000 : 6000,
    perTick:
      Math.floor((stats.vit + characterCardBonuses(character).vit) / 5) +
      Math.max(1, Math.floor(maxHealth / 200)),
  };
}

export function recoverVitals(
  previous: HuntState,
  current: HuntState,
  healthAfterPotion: number,
  character: Character,
  dtMs: number,
  nextSitting: boolean,
) {
  const { maxHealth, maxSp, stats } = character;
  if (current.health === 0) {
    return { health: 0, sp: current.sp, healthRecoveryMs: 0, spRecoveryMs: 0 };
  }

  // rAthena status_calc_regen and natural_healhp/sp_interval in conf/battle/player.conf.
  const speed = previous.sitting ? 2 : 1;
  const hp = naturalHealthRecovery(character, previous.sitting);
  const health = recover(
    current.health,
    maxHealth,
    healthAfterPotion < maxHealth ? previous.healthRecoveryMs + dtMs : 0,
    hp.intervalMs,
    hp.perTick,
  );
  const sp = recover(
    current.sp,
    maxSp,
    previous.sp < maxSp ? previous.spRecoveryMs + dtMs : 0,
    8000 / speed,
    1 + Math.floor(stats.int / 6) + Math.floor(maxSp / 100),
  );
  const samePosture = previous.sitting === nextSitting;

  return {
    health: health.value,
    healthRecoveryMs: samePosture ? health.elapsed : 0,
    sp: sp.value,
    spRecoveryMs: samePosture ? sp.elapsed : 0,
  };
}
