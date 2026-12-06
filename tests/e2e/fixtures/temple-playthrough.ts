import { startApp } from "../../../src/bootstrap";
import type { LootRng } from "../../../src/domain/hunt";
import {
  grassRatCard,
  ironShieldS1,
  leatherArmorS1,
  mineBladeS1,
  oldBlade,
  ore,
  oreBeetleCard,
  redPotion,
  tideBlade,
  tidePriestCard,
} from "../../../src/domain/items";
import type { CharacterSaveV4 } from "../../../src/domain/save-format";
import { templeGatekeeper, templePriest } from "../../../src/domain/temple";
import { GameSession } from "../../../src/session/game-session";
import { createCharacterSave } from "../../../src/storage/character-save";
import { starterSave } from "../saved-character";

const save = {
  ...starterSave,
  baseLevel: 26,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  stats: { str: 30, agi: 5, vit: 13, int: 1, dex: 22, luk: 1 },
  money: 20,
  equipped: { ...starterSave.equipped, weapon: 2, armor: 3, shield: 4 },
  nextEquipmentId: 5,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 4 },
    cards: {},
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: mineBladeS1.id, refine: 3, sockets: [null] },
      { id: 3, kindId: leatherArmorS1.id, refine: 3, sockets: [grassRatCard.id] },
      { id: 4, kindId: ironShieldS1.id, refine: 0, sockets: [oreBeetleCard.id] },
    ],
  },
} satisfies CharacterSaveV4;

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
window.gameplayStorage.setItem("fakero:save", JSON.stringify(save));
startApp(root, new GameSession(createCharacterSave(() => window.gameplayStorage)), loot);
