import { startApp } from "../../../src/bootstrap";
import type { LootRng } from "../../../src/domain/hunt";
import {
  grassRatCard,
  leatherArmor,
  mineBlade,
  oldBlade,
  ore,
  oreBeetleCard,
  redPotion,
  tideBlade,
  tidePriestCard,
} from "../../../src/domain/items";
import type { CharacterSaveV3 } from "../../../src/domain/save-format";
import { templeGatekeeper, templePriest } from "../../../src/domain/temple";
import { GameSession } from "../../../src/session/game-session";
import { createCharacterSave } from "../../../src/storage/character-save";

const save = {
  schemaVersion: 3,
  baseLevel: 26,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  stats: { str: 30, agi: 5, vit: 13, int: 1, dex: 22, luk: 1 },
  money: 20,
  equipped: { weapon: 2, armor: 3 },
  nextEquipmentId: 4,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 4 },
    cards: {},
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBlade.id, refine: 3, sockets: [grassRatCard.id] },
      { id: 3, kindId: leatherArmor.id, refine: 3, sockets: [oreBeetleCard.id] },
    ],
  },
} satisfies CharacterSaveV3;

const priestDropRolls = new Map<string, number>([
  [tidePriestCard.id, 0],
  [redPotion.id, 1],
]);
const gatekeeperDropRolls = new Map<string, number>([
  [tideBlade.id, 0],
  [ore.id, 0],
]);

const loot: LootRng = {
  roll(monster, item) {
    const fixed =
      monster.kind.id === templePriest.id && monster.spawnZoneId === "southwest-priest"
        ? priestDropRolls
        : monster.kind.id === templeGatekeeper.id
          ? gatekeeperDropRolls
          : undefined;
    const roll = fixed?.get(item.id);
    if (roll !== undefined) {
      fixed?.delete(item.id);
      return roll;
    }
    return Math.random();
  },
};

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
// This bundle runs only on the first page load. Reload uses the regular game and its save.
window.localStorage.setItem("fakero:save", JSON.stringify(save));
startApp(root, new GameSession(createCharacterSave(() => window.localStorage)), loot);
