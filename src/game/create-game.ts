import Phaser from "phaser";
import type { AssetLoadStatus } from "../asset-load-status";
import type { LootRng } from "../domain/hunt";
import { findHuntGround } from "../domain/hunting-grounds";
import type { GameSession, SessionSnapshot } from "../session/game-session";
import type { DeathHitFeedback } from "./hit-feedback";
import {
  type ActorCel,
  attackRecoveryMs,
  deathCelCount,
  deathCelMs,
  drawActorCel,
  drawHeroDeath,
  type HeroDeath,
} from "./hunt-actor";
import { type HuntCameraZoom, type huntCameraView, huntViewport } from "./hunt-camera";
import { HuntScene, huntSceneKey } from "./hunt-scene";
import { AssetLoadingScene } from "./load-assets";
import { assetTimeoutMs } from "./runtime-assets";
import type { TouchInput } from "./touch-input";

export function createGame(
  parent: HTMLElement,
  session: GameSession,
  setAtEntrance: (value: boolean) => void,
  touch: TouchInput,
  reportAssets: (status: AssetLoadStatus) => void,
  lootRng?: LootRng,
) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    ...huntViewport,
    pixelArt: true,
    backgroundColor: "#18251e",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: "arcade" },
    input: { keyboard: false },
    loader: { maxRetries: 0, timeout: assetTimeoutMs },
  });

  let clearDeathOverlay: (() => void) | undefined;
  function showHeroDeath(
    { x, y, zoom }: ReturnType<typeof huntCameraView>,
    death: HeroDeath,
    feedback: DeathHitFeedback,
    contact?: ActorCel,
  ) {
    clearDeathOverlay?.();
    const overlay = document.createElement("canvas");
    overlay.className = "hero-death-overlay";
    overlay.width = game.canvas.width;
    overlay.height = game.canvas.height;
    const context = overlay.getContext("2d");
    if (!context) return;

    // The hunt stops when the hero falls. Finish rendering the last hits here.
    parent.append(overlay);
    const draw = (age: number) => {
      context.clearRect(0, 0, overlay.width, overlay.height);
      context.save();
      context.setTransform(zoom, 0, 0, zoom, -x * zoom, -y * zoom);
      const index = Math.floor(age / deathCelMs);
      if (index < deathCelCount) drawHeroDeath(context, death, index);
      if (contact && age < attackRecoveryMs) drawActorCel(context, contact);
      feedback.drawFlashes(context, age);
      feedback.drawNumbers(context, age);
      context.restore();
    };
    draw(0);
    const beganAt = performance.now();
    const duration = Math.max(deathCelMs * deathCelCount, feedback.durationMs);
    let request: number;
    const clear = () => {
      cancelAnimationFrame(request);
      overlay.remove();
      clearDeathOverlay = undefined;
    };
    const animate = (now: number) => {
      const age = Math.max(0, now - beganAt);
      if (age >= duration) {
        clear();
        return;
      }
      draw(age);
      request = requestAnimationFrame(animate);
    };
    request = requestAnimationFrame(animate);
    clearDeathOverlay = clear;
  }

  const huntScene = new HuntScene(session, setAtEntrance, touch, lootRng, showHeroDeath);
  const removeProbe = huntScene.installProbe();
  let paused = false;
  function syncPause() {
    if (paused && game.scene.isActive(huntSceneKey)) {
      huntScene.clearControls();
      game.scene.pause(huntSceneKey);
    } else if (!paused && game.scene.isPaused(huntSceneKey)) {
      huntScene.clearControls();
      game.scene.resume(huntSceneKey);
    }
  }

  let unsubscribe: (() => void) | undefined;
  const assets = new AssetLoadingScene((status) => {
    reportAssets(status);
    if (status.type !== "ready") return;
    game.scene.add(huntSceneKey, huntScene);
    let activeMap: SessionSnapshot["map"] | undefined;
    const syncScene = () => {
      const { map, downed } = session.getSnapshot();
      const nextMap = downed ? undefined : map;
      if (activeMap === nextMap) {
        return;
      }
      activeMap = nextMap;
      huntScene.updateIronWallDefense(0);
      const ground = nextMap && nextMap !== "town" ? findHuntGround(nextMap) : undefined;
      if (ground) {
        clearDeathOverlay?.();
        game.scene.start(huntSceneKey, ground);
        syncPause();
      } else {
        setAtEntrance(false);
        game.scene.stop(huntSceneKey);
      }
    };
    unsubscribe = session.subscribe(syncScene);
    syncScene();
    game.scene.stop(assets);
  });
  const startAssetLoading = () => {
    game.scene.add(assets.sys.settings.key, assets, true);
  };
  game.events.once(Phaser.Core.Events.READY, startAssetLoading);

  return {
    castFirstAid: () => huntScene.castFirstAid(),
    activateHotbar: (slot: number) => huntScene.activateHotbar(slot),
    setHotbarLift(report: (pixels: number) => void) {
      huntScene.reportHotbarLift = report;
    },
    setIronWallDefenseReporter(report: (hardDef: number) => void) {
      huntScene.reportIronWallDefense = report;
    },
    setControlFeedback(report: (message: string, pending: boolean) => void) {
      huntScene.reportControlFeedback = report;
    },
    setTouchMode(value: boolean) {
      huntScene.setTouchMode(value);
    },
    setCameraZoom(value: HuntCameraZoom) {
      huntScene.setCameraZoom(value);
    },
    setPaused(value: boolean) {
      paused = value;
      syncPause();
    },
    destroy() {
      clearDeathOverlay?.();
      removeProbe?.();
      unsubscribe?.();
      game.events.off(Phaser.Core.Events.READY, startAssetLoading);
      assets.cancel();
      game.destroy(true);
    },
  };
}
