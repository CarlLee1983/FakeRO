import { render } from "preact";
import { createGame } from "./game/create-game";
import { TouchInput } from "./game/touch-input";
import { GameSession } from "./session/game-session";
import { createCharacterSave } from "./storage/character-save";
import { App } from "./ui/app";
import "./ui/style.css";

const root = document.getElementById("game-shell");
if (!root) {
  throw new Error("找不到遊戲容器");
}

const session = new GameSession(createCharacterSave(() => window.localStorage));
const syncVisibility = () =>
  session.dispatch({ type: "visibility-changed", hidden: document.hidden });
document.addEventListener("visibilitychange", syncVisibility);
window.addEventListener("pageshow", syncVisibility);
// A full navigation also needs to flush pending progress before this document goes away.
window.addEventListener("pagehide", () =>
  session.dispatch({ type: "visibility-changed", hidden: true }),
);
syncVisibility();

const touch = new TouchInput();
render(
  <App
    session={session}
    touch={touch}
    mountGame={(host, setAtEntrance) => createGame(host, session, setAtEntrance, touch)}
  />,
  root,
);
