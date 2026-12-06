import { startApp } from "../../../src/bootstrap";
import type { LootRng } from "../../../src/domain/hunt";
import { ironShieldS1, mineBladeS1, ore, oreBeetleCard } from "../../../src/domain/items";
import { mineBeetle, southBeetlesZoneId } from "../../../src/domain/mine";
import { seededRng } from "../../../src/domain/rng";
import { GameSession } from "../../../src/session/game-session";
import { createCharacterSave } from "../../../src/storage/character-save";

function oneEntranceBeetle(shieldDrops: boolean): LootRng {
  const rolls = new Map<string, number>([
    [ore.id, 0.1],
    [mineBladeS1.id, shieldDrops ? 1 : 0.01],
    [oreBeetleCard.id, shieldDrops ? 0.0039 : 1],
    [ironShieldS1.id, shieldDrops ? 0.0099 : 1],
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
      // Only the chosen beetle drops from this fixture.
      return 1;
    },
  };
}

const query = new URLSearchParams(location.search);
const refineRolls = query.get("refine-rolls");
const rolls = refineRolls?.split(",").map(Number);
const save = createCharacterSave(() => window.gameplayStorage);
const combatRng = seededRng(168);
let refining = false;
const session = new GameSession(save, {
  next() {
    if (!refining || !rolls) return combatRng.next();
    const roll = rolls.shift();
    if (roll === undefined) throw new Error("測試精煉次數超過預期");
    return roll;
  },
});
const confirmTransaction = session.confirmTransaction.bind(session);
session.confirmTransaction = (confirmation, transaction) => {
  refining = transaction.type === "refine";
  try {
    return confirmTransaction(confirmation, transaction);
  } finally {
    refining = false;
  }
};
const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
startApp(root, session, oneEntranceBeetle(query.has("shield-drops")));
