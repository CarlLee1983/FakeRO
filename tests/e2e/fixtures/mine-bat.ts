import { startApp } from "../../../src/bootstrap";
import { leatherArmorS1 } from "../../../src/domain/items";
import { caveBat } from "../../../src/domain/mine";
import { GameSession } from "../../../src/session/game-session";
import { createCharacterSave } from "../../../src/storage/character-save";

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
const session = new GameSession(
  createCharacterSave(() => window.gameplayStorage),
  { next: () => 0.5 },
);
startApp(root, session, {
  roll: (monster, item) =>
    monster.kind.id === caveBat.id && item.id === leatherArmorS1.id ? 0 : 1,
});
