import Phaser from "phaser";
import type { LootRng } from "../domain/hunt";
import { findHuntGround } from "../domain/hunting-grounds";
import type { GameSession, SessionSnapshot } from "../session/game-session";
import { HuntProbe, installHuntProbe } from "./hunt-probe";
import { HuntScene, huntSceneKey } from "./hunt-scene";
import type { TouchInput } from "./touch-input";

export function createGame(
  parent: HTMLElement,
  session: GameSession,
  setAtEntrance: (value: boolean) => void,
  touch: TouchInput,
  lootRng?: LootRng,
) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 960,
    height: 540,
    backgroundColor: "#18251e",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: "arcade" },
    input: { keyboard: false },
  });

  const probe = new URLSearchParams(window.location.search).has("e2e")
    ? new HuntProbe()
    : undefined;
  const huntScene = new HuntScene(session, setAtEntrance, touch, lootRng, probe);
  const removeProbe = probe && installHuntProbe(() => huntScene.readProbeSnapshot());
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
  game.events.once(Phaser.Core.Events.READY, () => {
    game.scene.add(huntSceneKey, huntScene);
    let activeMap: SessionSnapshot["map"] | undefined;
    const syncScene = () => {
      const { map } = session.getSnapshot();
      if (activeMap === map) {
        return;
      }
      activeMap = map;
      const ground = map === "town" ? undefined : findHuntGround(map);
      if (ground) {
        game.scene.start(huntSceneKey, ground);
        syncPause();
      } else {
        setAtEntrance(false);
        game.scene.stop(huntSceneKey);
      }
    };
    unsubscribe = session.subscribe(syncScene);
    syncScene();
  });

  return {
    setTouchMode(value: boolean) {
      huntScene.setTouchMode(value);
    },
    setPaused(value: boolean) {
      paused = value;
      syncPause();
    },
    destroy() {
      removeProbe?.();
      unsubscribe?.();
      game.destroy(true);
    },
  };
}
