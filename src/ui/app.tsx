import { useSyncExternalStore } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { AssetLoadStatus } from "../asset-load-status";
import type { FirstAidCastOutcome } from "../domain/first-aid";
import { ironGuardTrialFinishStage } from "../domain/iron-guard-trial";
import { type HuntCameraZoom, huntCameraZooms } from "../game/hunt-camera";
import { isSittingKey } from "../hunt-shortcuts";
import type { GameSession, PickupNotice, SessionSnapshot } from "../session/game-session";
import { skillDetails } from "../session/skill-details";
import type { TouchControlInput } from "../session/touch-controls";
import { equipmentDetails, townDetails } from "../session/town-details";
import { CharacterWindow, characterWindowId } from "./character-window";
import type { EquipmentChange } from "./equipment-ui";
import { HuntHotbar, useHotbarConfiguration } from "./hunt-hotbar";
import { InventoryWindow, inventoryWindowId } from "./inventory";
import { PlaytestClock } from "./playtest-clock";
import { QuestJournal, questJournalId } from "./quest-journal";
import { SaveRecovery } from "./save-recovery";
import { Shop } from "./shop";
import { SkillWindow, skillWindowId } from "./skill-window";
import { TouchControls } from "./touch-controls";
import { handleTouchRelease } from "./touch-release";
import { Town } from "./town";

const primaryTouch = "(pointer: coarse)";
const portraitOrientation = "(orientation: portrait)";
const huntNoticeMs = 3000;
const trialNotices = {
  death: "你在鐵衛試煉中倒下了。可向教官免費重試。",
  timeout: "鐵衛試煉時間到了。可向教官免費重試。",
  left: "你已離開鐵衛試煉。可向教官免費重試。",
  reload: "重新載入後，尚未完成的鐵衛試煉可向教官免費重試。",
  completed: "你已通過試煉，成為鐵衛。直劍已放入背包。",
  "reward-unavailable": "背包已無法新增裝備。本次未完成轉職。",
} satisfies Record<NonNullable<SessionSnapshot["trialOutcome"]>, string>;
const progressWindows = [
  { id: characterWindowId, label: "角色", shortcut: "A" },
  { id: skillWindowId, label: "技能", shortcut: "S" },
  { id: inventoryWindowId, label: "背包", shortcut: "E" },
  { id: questJournalId, label: "任務日誌", shortcut: null },
] as const;
type ProgressWindowId = (typeof progressWindows)[number]["id"];

interface DisplayedPickup {
  readonly notice: PickupNotice;
  readonly expiresAt: number;
}

function TrialStatus({
  remainingMs,
  stage,
  remainingMonsters,
}: NonNullable<SessionSnapshot["trial"]>) {
  const seconds = Math.ceil(remainingMs / 1000);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <>
      <span role="timer" aria-label="試煉剩餘時間">
        剩餘 {clock}
      </span>
      <span role="status">
        {stage < ironGuardTrialFinishStage
          ? `第 ${stage} 段 · 剩餘 ${remainingMonsters} 隻怪物`
          : "道路已打通，請前往終點"}
      </span>
    </>
  );
}

interface AppProps {
  session: GameSession;
  touch: TouchControlInput;
  onCharacterSelection?: () => void;
  mountGame: (
    host: HTMLDivElement,
    setAtEntrance: (value: boolean) => void,
    reportAssets: (status: AssetLoadStatus) => void,
  ) => {
    setPaused(value: boolean): void;
    setTouchMode?(value: boolean): void;
    setCameraZoom?(value: HuntCameraZoom): void;
    castFirstAid?(): FirstAidCastOutcome | undefined;
    activateHotbar?(slot: number): void;
    setHotbarLift?(report: (pixels: number) => void): void;
    setIronWallDefenseReporter?(report: (hardDef: number) => void): void;
    setControlFeedback?(report: (message: string, pending: boolean) => void): void;
    destroy(): void;
  };
}

export function App({ session, touch, mountGame, onCharacterSelection }: AppProps) {
  const {
    map,
    character,
    downed,
    reviveVitals,
    saveFailed,
    loadProblem,
    unsavedPlay,
    pickupNotices,
    questProgressNotices,
    trial,
    trialOutcome,
  } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [atEntrance, setAtEntrance] = useState(false);
  const [hotbarLift, setHotbarLift] = useState(0);
  const [cameraZoom, setCameraZoom] = useState<HuntCameraZoom>(1);
  const applyCameraZoom = useRef<(value: HuntCameraZoom) => void>(() => {});
  const [assets, reportAssets] = useState<AssetLoadStatus>({ type: "loading" });
  const [displayedPickups, setDisplayedPickups] = useState<readonly DisplayedPickup[]>([]);
  const [questNotice, setQuestNotice] = useState<string>();
  const [ironWallHardDef, setIronWallHardDef] = useState(0);
  const [controlFeedback, setControlFeedback] = useState<{ message: string; pending: boolean }>();
  const activateHotbar = useRef<(slot: number) => void>(() => {});
  const hotbarEnabled = map !== "town" && !downed;
  const hotbarConfiguration = useHotbarConfiguration(hotbarEnabled);
  const hotbarSources = hotbarEnabled ? hotbarConfiguration.sourceProps : undefined;

  useEffect(() => {
    if (!hotbarEnabled) setControlFeedback(undefined);
  }, [hotbarEnabled, map]);

  useEffect(() => {
    if (!controlFeedback || controlFeedback.pending) return;
    const timeout = setTimeout(() => setControlFeedback(undefined), huntNoticeMs);
    return () => clearTimeout(timeout);
  }, [controlFeedback]);
  const deliveredPickups = useRef(new WeakSet<PickupNotice>());
  const canvasHost = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const deathMenu = useRef<HTMLDialogElement>(null);
  const [touchMode, setTouchMode] = useState(() => matchMedia(primaryTouch).matches);
  const [portrait, setPortrait] = useState(
    () => touchMode && matchMedia(portraitOrientation).matches,
  );
  const [progressWindow, setProgressWindow] = useState<ProgressWindowId | null>(null);
  const toggleProgressWindow = (id: ProgressWindowId) => {
    setProgressWindow((open) => (open === id ? null : id));
  };
  const [paused, setPaused] = useState(false);
  const syncPause = useRef(() => {});
  const castFirstAid = useRef<() => FirstAidCastOutcome | undefined>(() => undefined);

  useEffect(() => {
    if (!canvasHost.current) return;
    let assetsReady = false;
    const game = mountGame(canvasHost.current, setAtEntrance, (status) => {
      if (status.type === "ready") {
        assetsReady = true;
        syncPause.current();
      }
      reportAssets(status);
    });
    castFirstAid.current = () => game.castFirstAid?.();
    activateHotbar.current = (slot) => game.activateHotbar?.(slot);
    applyCameraZoom.current = (zoom) => game.setCameraZoom?.(zoom);
    game.setHotbarLift?.(setHotbarLift);
    game.setIronWallDefenseReporter?.(setIronWallHardDef);
    game.setControlFeedback?.((message, pending) => {
      setControlFeedback(message ? { message, pending } : undefined);
    });
    const orientation = matchMedia(portraitOrientation);
    const primary = matchMedia(primaryTouch);
    const anyFine = matchMedia("(any-pointer: fine)");
    let usingTouch = primary.matches;
    const sync = () => {
      const portrait = usingTouch && orientation.matches;
      const menuOrPortrait = portrait || Boolean(menu.current?.open);
      const blocked = document.hidden || menuOrPortrait;
      session.setPlaytestPaused(!assetsReady || menuOrPortrait);
      game.setTouchMode?.(usingTouch);
      game.setPaused(blocked);
      setTouchMode(usingTouch);
      setPortrait(portrait);
      setPaused(blocked);
    };
    const usePointer = (event: PointerEvent) => {
      if (!event.isTrusted) return;
      if (event.pointerType === "mouse" && usingTouch) {
        usingTouch = false;
        sync();
      } else if (event.pointerType === "touch" && event.type === "pointerdown" && !usingTouch) {
        usingTouch = true;
        sync();
      }
    };
    const useDesktopKey = (event: KeyboardEvent) => {
      const { key, repeat, altKey, ctrlKey, metaKey, shiftKey } = event;
      if (!usingTouch || !anyFine.matches || repeat || altKey || ctrlKey || metaKey || shiftKey)
        return;
      if (!isSittingKey(event) && !/^F(?:[1-9]|12)$/.test(key)) return;
      usingTouch = false;
      sync();
    };
    const usePrimary = () => {
      usingTouch = primary.matches;
      sync();
    };
    syncPause.current = sync;
    const lifecycle = new AbortController();
    const { signal } = lifecycle;
    document.addEventListener("visibilitychange", sync, { signal });
    orientation.addEventListener("change", sync, { signal });
    primary.addEventListener("change", usePrimary, { signal });
    // Switch before the canvas or touch buttons receive the same input event.
    window.addEventListener("pointerdown", usePointer, { capture: true, signal });
    window.addEventListener("pointermove", usePointer, { capture: true, signal });
    window.addEventListener("keydown", useDesktopKey, { capture: true, signal });
    sync();
    return () => {
      lifecycle.abort();
      applyCameraZoom.current = () => {};
      game.destroy();
    };
  }, [mountGame, session]);

  useEffect(() => {
    applyCameraZoom.current(cameraZoom);
  }, [cameraZoom, mountGame, session]);

  useEffect(() => {
    if (map === "town" && menu.current?.open) {
      menu.current.close();
      syncPause.current();
    }
  }, [map]);

  const progressWindowsAvailable = assets.type === "ready" && !loadProblem && !downed && !portrait;
  const progressShortcutsAvailable = progressWindowsAvailable && !touchMode;
  useLayoutEffect(() => {
    if (!progressShortcutsAvailable) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const progress = progressWindows.find(
        ({ shortcut }) => shortcut && event.code === `Key${shortcut}`,
      );
      if (
        !progress ||
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.defaultPrevented ||
        document.querySelector("dialog:modal")
      )
        return;
      event.preventDefault();
      if (!event.repeat) toggleProgressWindow(progress.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [progressShortcutsAvailable]);

  useLayoutEffect(() => {
    const dialog = deathMenu.current;
    if (downed && !portrait && dialog && !dialog.open) dialog.showModal();
  }, [downed, portrait, assets.type]);

  useLayoutEffect(() => {
    if (map === "town" || downed) {
      deliveredPickups.current = new WeakSet();
      setDisplayedPickups([]);
      return;
    }
    if (pickupNotices.length === 0) return;

    const now = performance.now();
    const arrivals: DisplayedPickup[] = [];
    for (const notice of pickupNotices) {
      // A newer snapshot can still include notices already shown on the previous paint.
      if (deliveredPickups.current.has(notice)) continue;
      deliveredPickups.current.add(notice);
      arrivals.push({ notice, expiresAt: now + huntNoticeMs });
    }
    if (arrivals.length > 0) {
      setDisplayedPickups((current) => [
        ...current.filter(({ expiresAt }) => expiresAt > now),
        ...arrivals,
      ]);
    }
    session.acknowledgePickupNotices(pickupNotices);
  }, [map, downed, pickupNotices, session]);

  useLayoutEffect(() => {
    if (map === "town" || downed) {
      setQuestNotice(undefined);
      return;
    }
    const latest = questProgressNotices.at(-1);
    if (latest === undefined) return;
    setQuestNotice(latest);
    session.clearQuestProgressNotices(questProgressNotices);
  }, [map, downed, questProgressNotices, session]);

  useEffect(() => {
    if (questNotice === undefined) return;
    const timeout = setTimeout(() => setQuestNotice(undefined), huntNoticeMs);
    return () => clearTimeout(timeout);
  }, [questNotice]);

  const nextExpiry = displayedPickups[0]?.expiresAt;
  useEffect(() => {
    if (nextExpiry === undefined) return;
    const timeout = setTimeout(
      () => {
        const now = performance.now();
        setDisplayedPickups((current) => current.filter(({ expiresAt }) => expiresAt > now));
      },
      Math.max(0, Math.ceil(nextExpiry - performance.now())),
    );
    return () => clearTimeout(timeout);
  }, [nextExpiry]);

  const collected = displayedPickups.flatMap(({ notice }) =>
    notice.type === "rare" ? [notice.name] : [],
  );
  const blocked = new Set(
    displayedPickups.flatMap(({ notice }) => {
      if (notice.type !== "blocked") return [];
      const reason = notice.reason === "equipment-id-exhausted" ? "裝備編號已達上限" : "堆疊已滿";
      return [`無法拾取 ${notice.name}（${reason}）`];
    }),
  );

  const groundName = session.huntGroundName(map);
  const returnToTown = () => {
    session.dispatch({ type: "return-to-town" });
    if (touchMode) setProgressWindow(null);
  };
  const town = map === "town" && !downed ? townDetails(character) : undefined;
  const skills = skillDetails(character);
  const setEquipment: EquipmentChange = (equipmentId, action, position) => {
    const previous = session.getSnapshot().character;
    session.dispatch({ type: "set-equipment", equipmentId, action, position });
    return session.getSnapshot().character !== previous;
  };
  const showPlaytest = session.getPlaytestExport() !== null;
  const saveWarning = unsavedPlay
    ? "目前不存檔，離開網頁後此次進度會消失。"
    : saveFailed
      ? "存檔寫入失敗，最新進度尚未儲存。"
      : null;

  const openPauseMenu = () => {
    menu.current?.showModal();
    syncPause.current();
  };
  const renderProgressButtons = (includeInventory: boolean) =>
    progressWindowsAvailable &&
    progressWindows
      .filter(({ id }) => includeInventory || id !== inventoryWindowId)
      .map(({ id, label, shortcut }) => (
        <button
          key={id}
          type="button"
          aria-keyshortcuts={!touchMode && shortcut ? `Alt+${shortcut}` : undefined}
          aria-expanded={progressWindow === id}
          aria-controls={progressWindow === id ? id : undefined}
          onTouchEnd={handleTouchRelease(() => toggleProgressWindow(id))}
          onClick={() => toggleProgressWindow(id)}
        >
          {label}
        </button>
      ));
  const progressButtons = renderProgressButtons(true);
  const cycleCameraZoom = () => {
    setCameraZoom((current) => {
      const next = (huntCameraZooms.indexOf(current) + 1) % huntCameraZooms.length;
      return huntCameraZooms[next] ?? 1;
    });
  };
  const zoomButton = (
    <button
      type="button"
      class="hunt-zoom"
      aria-label={`獵場縮放 ${cameraZoom}×`}
      title="切換獵場縮放"
      onTouchEnd={handleTouchRelease(cycleCameraZoom)}
      onClick={cycleCameraZoom}
    >
      {cameraZoom}×
    </button>
  );
  const huntActions = (
    <>
      {touchMode && zoomButton}
      {(trial || atEntrance) && (
        <button type="button" onTouchEnd={handleTouchRelease(returnToTown)} onClick={returnToTown}>
          {trial ? "離開試煉" : "返回城鎮"}
        </button>
      )}
      <button type="button" onTouchEnd={handleTouchRelease(openPauseMenu)} onClick={openPauseMenu}>
        暫停
      </button>
    </>
  );
  const moveHuntActions = touchMode && progressWindow !== null;
  const windowHuntActions =
    !town && moveHuntActions ? <div class="hunt-menu-buttons">{huntActions}</div> : undefined;
  const canvas = <div ref={canvasHost} class="game-canvas" aria-hidden="true" />;
  if (assets.type !== "ready") {
    return (
      <>
        {canvas}
        <div class="asset-loading">
          {assets.type === "failed" ? (
            <>
              <p role="alert">素材載入失敗</p>
              <button type="button" onClick={() => window.location.reload()}>
                重新載入
              </button>
            </>
          ) : (
            <>
              <label for="asset-progress">正在載入素材</label>
              <progress id="asset-progress" value={assets.progress} />
            </>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {canvas}
      <div
        hidden={portrait}
        data-touch-mode={touchMode ? "" : undefined}
        data-live-hunt={hotbarEnabled || undefined}
        style={{
          "--hotbar-lift": `min(${(hotbarLift / 540) * 100}dvh, ${(hotbarLift / 960) * 100}vw)`,
        }}
      >
        {loadProblem ? (
          <SaveRecovery
            problem={loadProblem}
            session={session}
            onCharacterSelection={onCharacterSelection}
          />
        ) : town ? (
          <Town
            character={character}
            details={town}
            reviveVitals={reviveVitals}
            session={session}
            grounds={session.huntingGroundPreviews}
            onEquipmentChange={setEquipment}
            saveWarning={saveWarning}
            playtest={showPlaytest}
            progressButtons={progressButtons}
            workbenchProgressButtons={renderProgressButtons(false)}
            trialNotice={trialOutcome ? trialNotices[trialOutcome] : undefined}
            onCharacterSelection={onCharacterSelection}
            shop={<Shop details={town} session={session} saveWarning={saveWarning} />}
            depart={(groundId) => session.dispatch({ type: "depart", groundId })}
          />
        ) : downed ? (
          !portrait && (
            <dialog
              ref={deathMenu}
              class="pause-menu death-menu"
              data-touch-mode={touchMode ? "" : undefined}
              aria-labelledby="death-title"
              aria-describedby={
                downed.cause === "iron-guard-trial" ? "trial-death-reason" : undefined
              }
              closedby="none"
              onCancel={(event) => event.preventDefault()}
            >
              <h1 id="death-title">角色已倒下</h1>
              {downed.cause === "iron-guard-trial" && (
                <p id="trial-death-reason">
                  鐵衛試煉已因倒下而結束。回到存點後，可向教官免費重試。
                </p>
              )}
              <p>
                損失 Base {downed.experienceLoss.base}、Job {downed.experienceLoss.job} 經驗
              </p>
              {saveWarning && <p role="alert">{saveWarning}</p>}
              <button
                type="button"
                onClick={() => session.dispatch({ type: "return-to-save-point" })}
              >
                回到存點
              </button>
            </dialog>
          )
        ) : (
          <>
            <div
              class="hunt-controls"
              data-ground={map}
              data-touch-mode={touchMode ? "" : undefined}
            >
              <div class="hunt-menu-buttons">
                {!moveHuntActions && huntActions}
                {!touchMode && progressButtons}
              </div>
              <div class="hunt-label">
                <div class="hunt-label-details">
                  <div class="hunt-label-title">
                    <strong>{groundName}</strong>
                    {showPlaytest && <PlaytestClock session={session} paused={paused} />}
                  </div>
                  {trial ? (
                    <TrialStatus {...trial} />
                  ) : (
                    !touchMode && <span>點地移動／按住跟隨　點怪物鎖定　Insert 坐下</span>
                  )}
                </div>
                {!touchMode && zoomButton}
              </div>
            </div>
            {!paused && (
              <HuntHotbar
                character={character}
                touchMode={touchMode}
                configuration={hotbarConfiguration}
                change={(change) => session.dispatch({ type: "configure-hotbar", change })}
                activate={(slot) => activateHotbar.current(slot)}
              />
            )}
            {touchMode && !paused && (
              <TouchControls
                input={touch}
                sittingUnlocked={skills.sittingUnlocked}
                progressButtons={progressButtons}
              />
            )}
          </>
        )}
        {progressWindowsAvailable && progressWindow === characterWindowId && (
          <CharacterWindow
            character={character}
            ironWallHardDef={ironWallHardDef}
            touchMode={touchMode}
            onClose={() => setProgressWindow(null)}
            headerActions={windowHuntActions}
            confirm={(stats) => session.dispatch({ type: "allocate-stats", stats })}
          />
        )}
        {progressWindowsAvailable && progressWindow === skillWindowId && (
          <SkillWindow
            key={map}
            details={skills}
            onClose={() => setProgressWindow(null)}
            headerActions={windowHuntActions}
            learn={(level) => session.dispatch({ type: "learn-basic-skill", level })}
            learnIronGuard={(skill) => session.dispatch({ type: "learn-iron-guard-skill", skill })}
            hotbarSources={hotbarSources}
            castFirstAid={map !== "town" && !paused ? () => castFirstAid.current() : undefined}
          />
        )}
        {progressWindowsAvailable && progressWindow === inventoryWindowId && (
          <InventoryWindow
            character={character}
            details={town?.workbench ?? equipmentDetails(character)}
            hotbarSources={hotbarSources}
            onEquipmentChange={setEquipment}
            onClose={() => setProgressWindow(null)}
            headerActions={windowHuntActions}
          />
        )}
        {progressWindowsAvailable && progressWindow === questJournalId && (
          <QuestJournal
            quests={character.quests}
            headerActions={windowHuntActions}
            onAbandonTrial={town ? () => session.abandonIronGuardTrial() : undefined}
            onClose={() => {
              document
                .querySelector<HTMLButtonElement>(`button[aria-controls="${questJournalId}"]`)
                ?.focus();
              setProgressWindow(null);
            }}
          />
        )}
        {town && showPlaytest && <PlaytestClock session={session} paused={paused} town />}
        <div role="status" class="hunt-pickup">
          {map !== "town" && (
            <>
              {controlFeedback && <p>{controlFeedback.message}</p>}
              {questNotice && <p class="quest-progress-notice">{questNotice}</p>}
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
        hidden={portrait}
        data-touch-mode={touchMode ? "" : undefined}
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
