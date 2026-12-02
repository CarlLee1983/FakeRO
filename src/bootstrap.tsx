import { render } from "preact";
import type { LootRng } from "./domain/hunt";
import { createGame } from "./game/create-game";
import { TouchInput } from "./game/touch-input";
import type { GameSession } from "./session/game-session";
import { App } from "./ui/app";

export function startApp(root: HTMLElement, session: GameSession, lootRng?: LootRng) {
  session.setPlaytestPaused(true);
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
      mountGame={(host, setAtEntrance, reportAssets) =>
        createGame(host, session, setAtEntrance, touch, reportAssets, lootRng)
      }
    />,
    root,
  );
}
