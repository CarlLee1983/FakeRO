import { useSyncExternalStore } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { meadow } from "../domain/meadow";
import { createGame } from "../game/create-game";
import type { GameSession } from "../session/game-session";

import { Town } from "./town";

export function App({ session }: { session: GameSession }) {
  const { map, character } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [atEntrance, setAtEntrance] = useState(false);
  const canvasHost = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (canvasHost.current) {
      return createGame(canvasHost.current, session, setAtEntrance);
    }
  }, [session]);

  return (
    <>
      <div ref={canvasHost} class="game-canvas" aria-hidden="true" />
      {map === "town" ? (
        <Town character={character} depart={() => session.dispatch({ type: "depart" })} />
      ) : (
        <div class="hunt-controls">
          <div class="hunt-label">
            <strong>{meadow.name}</strong>
            <span>WASD 移動　空白鍵普攻　E 紅藥</span>
          </div>
          {atEntrance && (
            <button type="button" onClick={() => session.dispatch({ type: "return-to-town" })}>
              返回城鎮
            </button>
          )}
        </div>
      )}
    </>
  );
}
