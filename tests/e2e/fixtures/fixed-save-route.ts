import { startApp } from "../../../src/bootstrap";
import type { LootRng } from "../../../src/domain/hunt";
import {
  grassRatCard,
  leatherArmorS1,
  mineBladeS1,
  oldBlade,
  ore,
  redPotion,
} from "../../../src/domain/items";
import { grassRat } from "../../../src/domain/meadow";
import { mineBeetle } from "../../../src/domain/mine";
import type { CharacterSaveV4 } from "../../../src/domain/save-format";
import { templeGatekeeper } from "../../../src/domain/temple";
import { GameSession } from "../../../src/session/game-session";
import { rngForSeed } from "../../../src/session/session-rng";
import { createCharacterSave } from "../../../src/storage/character-save";
import { starterSave } from "../saved-character";

const save = {
  ...starterSave,
  baseLevel: 26,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  // Start with unrefined gear and stats appropriate for the temple's Lv. 28 Gatekeeper.
  stats: { str: 30, agi: 5, vit: 13, int: 1, dex: 22, luk: 1 },
  money: 80,
  equipped: { ...starterSave.equipped, weapon: 1, armor: 2 },
  nextEquipmentId: 3,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 4 },
    cards: {},
    equipment: [
      { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
      { id: 2, kindId: leatherArmorS1.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV4;

const fixedDrops = new Map<string, Set<string>>([
  [grassRat.id, new Set([grassRatCard.id])],
  [mineBeetle.id, new Set([mineBladeS1.id, ore.id])],
  [templeGatekeeper.id, new Set([ore.id])],
]);
const loot: LootRng = {
  roll(monster, item) {
    return fixedDrops.get(monster.kind.id)?.delete(item.id) ? 0 : 1;
  },
};

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
// Only the first navigation uses this bundle. Reload uses the normal game and saved character.
window.gameplayStorage.setItem("fakero:save", JSON.stringify(save));
const rng = rngForSeed(new URLSearchParams(window.location.search).get("seed"));
startApp(
  root,
  new GameSession(
    createCharacterSave(() => window.gameplayStorage),
    rng,
  ),
  loot,
);
