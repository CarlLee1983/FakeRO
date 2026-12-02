import { useSyncExternalStore } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GameSession, PickupNotice } from "../session/game-session";
import type { TouchControlInput } from "../session/touch-controls";
import { townDetails } from "../session/town-details";

import { SaveRecovery } from "./save-recovery";
import { Shop } from "./shop";
import { TouchControls } from "./touch-controls";
import { Town } from "./town";

const touchPortrait = "(any-pointer: coarse) and (orientation: portrait)";

interface AppProps {
  session: GameSession;
  touch: TouchControlInput;
  mountGame: (
    host: HTMLDivElement,
    setAtEntrance: (value: boolean) => void,
  ) => { setPaused(value: boolean): void; destroy(): void };
}

export function App({ session, touch, mountGame }: AppProps) {
  const { map, character, saveFailed, loadProblem, unsavedPlay, pickupNotices } =
    useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [atEntrance, setAtEntrance] = useState(false);
  const [pickupNotice, setPickupNotice] = useState<readonly PickupNotice[]>([]);
  const canvasHost = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [portrait, setPortrait] = useState(() => matchMedia(touchPortrait).matches);
  const [paused, setPaused] = useState(false);
  const syncPause = useRef(() => {});

  useEffect(() => {
    if (!canvasHost.current) return;
    const game = mountGame(canvasHost.current, setAtEntrance);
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
  }, [mountGame]);

  useEffect(() => {
    if (map === "town" && menu.current?.open) {
      menu.current.close();
      syncPause.current();
    }
  }, [map]);

  useEffect(() => {
    if (map === "town") {
      setPickupNotice([]);
    } else if (pickupNotices.length > 0) {
      setPickupNotice(pickupNotices);
      session.acknowledgePickupNotices(pickupNotices);
    }
  }, [map, pickupNotices, session]);

  useEffect(() => {
    if (pickupNotice.length === 0) return;
    const timeout = setTimeout(() => setPickupNotice([]), 3000);
    return () => clearTimeout(timeout);
  }, [pickupNotice]);

  // Show unacknowledged arrivals on this paint, then retain them for the timed notice.
  const visiblePickups = pickupNotices.length > 0 ? pickupNotices : pickupNotice;
  const collected = visiblePickups.flatMap(({ type, name }) => (type === "rare" ? [name] : []));
  const blocked = new Set(
    visiblePickups.flatMap((notice) => {
      if (notice.type !== "blocked") return [];
      const reason = notice.reason === "equipment-id-exhausted" ? "裝備編號已達上限" : "堆疊已滿";
      return [`無法拾取 ${notice.name}（${reason}）`];
    }),
  );

  const groundName = session.huntGroundName(map);
  const town = map === "town" ? townDetails(character) : undefined;
  const saveWarning = unsavedPlay
    ? "目前不存檔，離開網頁後此次進度會消失。"
    : saveFailed
      ? "存檔寫入失敗，最新進度尚未儲存。"
      : null;

  return (
    <>
      <div ref={canvasHost} class="game-canvas" aria-hidden="true" />
      <div hidden={portrait}>
        {loadProblem ? (
          <SaveRecovery problem={loadProblem} session={session} />
        ) : town ? (
          <Town
            details={town}
            session={session}
            grounds={session.huntingGroundPreviews}
            onEquipmentChange={(equipmentId, action) => {
              const previous = session.getSnapshot().character;
              session.dispatch({ type: "set-equipment", equipmentId, action });
              return session.getSnapshot().character !== previous;
            }}
            saveWarning={saveWarning}
            shop={<Shop details={town} session={session} saveWarning={saveWarning} />}
            depart={(groundId) => session.dispatch({ type: "depart", groundId })}
          />
        ) : (
          <>
            <div class="hunt-controls">
              <div class="hunt-label">
                <strong>{groundName}</strong>
                <span>WASD 移動　空白鍵普攻　Q 迴旋斬　E 紅藥　X 坐下／起身</span>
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
        <div role="status" class="hunt-pickup">
          {map !== "town" && (
            <>
              {collected.length > 0 && <p>拾取稀有物品 {collected.join("、")}</p>}
              {[...blocked].map((reason) => (
                <p key={reason}>{reason}</p>
              ))}
            </>
          )}
        </div>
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
