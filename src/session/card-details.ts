import type { CardDefinition } from "../domain/items";

function describeEffect(effect: CardDefinition["effect"]) {
  switch (effect.type) {
    case "vitality":
      return `VIT +${effect.vit}、HP 上限 +${effect.maxHealth}`;
    case "medium-damage-reduction":
      return `受到中型怪物的傷害 −${effect.percent}%`;
    case "fire-damage":
      return `對火屬性怪物的傷害 +${effect.percent}%`;
  }
}

export function cardDetails({ id, name, effect, scenario }: CardDefinition) {
  return { id, name, effectLabel: describeEffect(effect), scenario };
}
