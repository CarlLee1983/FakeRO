import { render } from "preact";
import type { LootRng } from "./domain/hunt";
import { createGame } from "./game/create-game";
import { TouchInput } from "./game/touch-input";
import type { GameSession } from "./session/game-session";
import { App } from "./ui/app";

export function startApp(
  root: HTMLElement,
  session: GameSession,
  lootRng?: LootRng,
  onCharacterSelection?: () => void,
) {
  session.setPlaytestPaused(true);
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const syncVisibility = () =>
    session.dispatch({ type: "visibility-changed", hidden: document.hidden });
  document.addEventListener("visibilitychange", syncVisibility, { signal });
  window.addEventListener("pageshow", syncVisibility, { signal });
  // A full navigation also needs to flush pending progress before this document goes away.
  window.addEventListener(
    "pagehide",
    () => session.dispatch({ type: "visibility-changed", hidden: true }),
    { signal },
  );
  syncVisibility();

  const touch = new TouchInput();
  render(
    <App
      session={session}
      touch={touch}
      onCharacterSelection={onCharacterSelection}
      mountGame={(host, setAtEntrance, reportAssets) =>
        createGame(host, session, setAtEntrance, touch, reportAssets, lootRng)
      }
    />,
    root,
  );

  return () => {
    lifecycle.abort();
    session.dispose();
    render(null, root);
  };
}
