import { minimumDamage } from "../domain/damage";
import { energyRules } from "../domain/hunt";
import type { CardDefinition } from "../domain/items";

function describeEffect(effect: CardDefinition["effect"]) {
  switch (effect.type) {
    case "kill-energy":
      return `每次擊殺回復 ${effect.amount} 能量，上限 ${energyRules.maximum}`;
    case "melee-damage":
      return `受到近戰傷害時，傷害乘 ${effect.multiplier}，向下取整，最低 ${minimumDamage}`;
    case "spin-radius":
      return `迴旋半徑 +${effect.amount} px`;
  }
}

export function cardDetails({ id, name, effect, scenario }: CardDefinition) {
  return { id, name, effectLabel: describeEffect(effect), scenario };
}
