import { startApp } from "../../../src/bootstrap";
import type { LootRng } from "../../../src/domain/hunt";
import {
  grassRatCard,
  leatherArmor,
  mineBlade,
  oldBlade,
  ore,
  redPotion,
} from "../../../src/domain/items";
import { grassRat } from "../../../src/domain/meadow";
import { mineBeetle } from "../../../src/domain/mine";
import type { CharacterSaveV2 } from "../../../src/domain/save-format";
import { GameSession } from "../../../src/session/game-session";
import { createCharacterSave } from "../../../src/storage/character-save";

const save = {
  schemaVersion: 2,
  baseLevel: 5,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  money: 30,
  equipped: { weapon: 1, armor: 2 },
  nextEquipmentId: 3,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 4 },
    cards: {},
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: leatherArmor.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV2;

const fixedDrops = new Map<string, Set<string>>([
  [grassRat.id, new Set([grassRatCard.id])],
  [mineBeetle.id, new Set([mineBlade.id, ore.id])],
]);
const loot: LootRng = {
  roll(monster, item) {
    // Guaranteed drops bypass this roll, including the Gatekeeper's three ore.
    return fixedDrops.get(monster.kind.id)?.delete(item.id) ? 0 : 1;
  },
};

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
// Only the first navigation uses this bundle. Reload uses the normal game and saved character.
window.localStorage.setItem("fakero:save", JSON.stringify(save));
startApp(root, new GameSession(createCharacterSave(() => window.localStorage)), loot);
