import { render } from "preact";
import { GameSession } from "./session/game-session";
import { App } from "./ui/app";
import "./ui/style.css";

const root = document.getElementById("game-shell");
if (!root) {
  throw new Error("找不到遊戲容器");
}

render(<App session={new GameSession()} />, root);
