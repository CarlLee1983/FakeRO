import { useSyncExternalStore } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { meadow } from "../domain/meadow";
import { createGame } from "../game/create-game";
import { TouchInput } from "../game/touch-input";
import type { GameSession } from "../session/game-session";

import { SaveRecovery } from "./save-recovery";
import { TouchControls } from "./touch-controls";
import { Town } from "./town";

const touchPortrait = "(any-pointer: coarse) and (orientation: portrait)";

export function App({ session }: { session: GameSession }) {
  const { map, character, saveFailed, loadProblem } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
  );
  const [atEntrance, setAtEntrance] = useState(false);
  const canvasHost = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [touch] = useState(() => new TouchInput());
  const [portrait, setPortrait] = useState(() => matchMedia(touchPortrait).matches);
  const [paused, setPaused] = useState(false);
  const syncPause = useRef(() => {});

  useEffect(() => {
    if (!canvasHost.current) return;
    const game = createGame(canvasHost.current, session, setAtEntrance, touch);
    const orientation = matchMedia(touchPortrait);
    const sync = () => {
      const blocked = document.hidden || orientation.matches || Boolean(menu.current?.open);
      game.setPaused(blocked);
      setPortrait(orientation.matches);
      setPaused(blocked);
    };
    syncPause.current = sync;
    document.addEventListener("visibilitychange", sync);
    orientation.addEventListener("change", sync);
    sync();
    return () => {
      document.removeEventListener("visibilitychange", sync);
      orientation.removeEventListener("change", sync);
      game.destroy();
    };
  }, [session, touch]);

  useEffect(() => {
    if (map === "town" && menu.current?.open) {
      menu.current.close();
      syncPause.current();
    }
  }, [map]);

  const saveWarning = saveFailed ? "存檔寫入失敗，最新進度尚未儲存。" : null;

  return (
    <>
      <div ref={canvasHost} class="game-canvas" aria-hidden="true" />
      <div hidden={portrait}>
        {loadProblem ? (
          <SaveRecovery problem={loadProblem} session={session} />
        ) : map === "town" ? (
          <Town character={character} depart={() => session.dispatch({ type: "depart" })} />
        ) : (
          <>
            <div class="hunt-controls">
              <div class="hunt-label">
                <strong>{meadow.name}</strong>
                <span>WASD 移動　空白鍵普攻　Q 迴旋斬　E 紅藥</span>
              </div>
              <div class="hunt-menu-buttons">
                {atEntrance && (
                  <button
                    type="button"
                    onClick={() => session.dispatch({ type: "return-to-town" })}
                  >
                    返回城鎮
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    menu.current?.showModal();
                    syncPause.current();
                  }}
                >
                  暫停
                </button>
              </div>
            </div>
            {!paused && <TouchControls input={touch} />}
          </>
        )}
        <div role="alert" class="save-alert">
          {saveWarning && <p>{saveWarning}</p>}
        </div>
      </div>
      <dialog
        ref={menu}
        class="pause-menu"
        aria-labelledby="pause-title"
        onClose={() => syncPause.current()}
      >
        <h2 id="pause-title">遊戲暫停</h2>
        <div role="alert">{saveWarning && <p>{saveWarning}</p>}</div>
        <button
          type="button"
          onClick={() => {
            menu.current?.close();
            syncPause.current();
          }}
        >
          繼續狩獵
        </button>
      </dialog>
      {portrait && <p class="rotate-notice">請轉為橫向</p>}
    </>
  );
}
