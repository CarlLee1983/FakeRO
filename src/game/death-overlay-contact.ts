import type { HuntMonster } from "../domain/hunt";

export function lethalAttackSource(contacts: readonly HuntMonster[]): HuntMonster | undefined {
  let source: HuntMonster | undefined;
  let latestPass = 0;
  for (const contact of contacts) {
    // advanceHunt settles melee, then dash/charge, then beam/sweep, in roster
    // order within each pass. After lethal damage no later attack can settle.
    const pass =
      contact.aimedAttack?.phase === "cooldown"
        ? 3
        : contact.dash?.phase === "cooldown"
          ? 2
          : contact.melee?.phase === "cooldown"
            ? 1
            : 0;
    if (pass === 0 || pass < latestPass) continue;
    source = contact;
    latestPass = pass;
  }
  return source;
}
