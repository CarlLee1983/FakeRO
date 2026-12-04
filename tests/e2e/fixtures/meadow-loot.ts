import { startApp } from "../../../src/bootstrap";
import { shortBlade } from "../../../src/domain/items";
import { thornBee } from "../../../src/domain/meadow";
import { GameSession } from "../../../src/session/game-session";
import { rngForSeed } from "../../../src/session/session-rng";
import { createCharacterSave } from "../../../src/storage/character-save";

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
const rng = rngForSeed(new URLSearchParams(window.location.search).get("seed"));
startApp(
  root,
  new GameSession(
    createCharacterSave(() => window.localStorage),
    rng,
  ),
  {
    roll: (monster, item) => (monster.kind.id === thornBee.id && item.id === shortBlade.id ? 0 : 1),
  },
);
