import { startApp } from "../../../src/bootstrap";
import type { LootRng } from "../../../src/domain/hunt";
import { mineBlade, ore, oreBeetleCard } from "../../../src/domain/items";
import { mineBeetle, southBeetlesZoneId } from "../../../src/domain/mine";
import { GameSession } from "../../../src/session/game-session";
import { createCharacterSave } from "../../../src/storage/character-save";

function oneEntranceBeetle(): LootRng {
  const rolls = new Map<string, number>([
    [ore.id, 0.1],
    [mineBlade.id, 0.01],
    [oreBeetleCard.id, 0.5],
  ]);
  let selected: number | undefined;
  return {
    roll(monster, item) {
      if (monster.kind.id === mineBeetle.id && monster.spawnZoneId === southBeetlesZoneId) {
        selected ??= monster.id;
        const roll = rolls.get(item.id);
        if (monster.id === selected && roll !== undefined) {
          rolls.delete(item.id);
          return roll;
        }
      }
      // Only the chosen beetle drops; a spin that fells a second beetle must not add loot.
      return 1;
    },
  };
}

const refineRolls = new URLSearchParams(location.search).get("refine-rolls");
const rolls = refineRolls?.split(",").map(Number);
const save = createCharacterSave(() => window.localStorage);
const session = new GameSession(
  save,
  rolls && {
    next() {
      const roll = rolls.shift();
      if (roll === undefined) throw new Error("測試精煉次數超過預期");
      return roll;
    },
  },
);
const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
startApp(root, session, oneEntranceBeetle());
