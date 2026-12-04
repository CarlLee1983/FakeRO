import { startApp } from "./bootstrap";
import { GameSession } from "./session/game-session";
import { rngForSeed } from "./session/session-rng";
import { createCharacterSave } from "./storage/character-save";
import { createPlaytestStorage } from "./storage/playtest-record";
import "./ui/style.css";

const root = document.getElementById("game-shell");
if (!root) {
  throw new Error("找不到遊戲容器");
}

const getStorage = () => window.localStorage;
const params = new URLSearchParams(window.location.search);
const playtest = params.has("playtest")
  ? { storage: createPlaytestStorage(getStorage), now: () => performance.now() }
  : undefined;

startApp(
  root,
  new GameSession(createCharacterSave(getStorage), rngForSeed(params.get("seed")), playtest),
);
