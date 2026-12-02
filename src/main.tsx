import { startApp } from "./bootstrap";
import { GameSession } from "./session/game-session";
import { createCharacterSave } from "./storage/character-save";
import "./ui/style.css";

const root = document.getElementById("game-shell");
if (!root) {
  throw new Error("找不到遊戲容器");
}

startApp(root, new GameSession(createCharacterSave(() => window.localStorage)));
