import Phaser from "phaser";
import type { GameSession, SessionSnapshot } from "../session/game-session";
import { MeadowScene, meadowSceneKey } from "./meadow-scene";
import type { TouchInput } from "./touch-input";

export function createGame(
  parent: HTMLElement,
  session: GameSession,
  setAtEntrance: (value: boolean) => void,
  touch: TouchInput,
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

  const meadowScene = new MeadowScene(session, setAtEntrance, touch);
  let paused = false;
  function syncPause() {
    if (paused && game.scene.isActive(meadowSceneKey)) {
      meadowScene.clearControls();
      game.scene.pause(meadowSceneKey);
    } else if (!paused && game.scene.isPaused(meadowSceneKey)) {
      meadowScene.clearControls();
      game.scene.resume(meadowSceneKey);
    }
  }

  let unsubscribe: (() => void) | undefined;
  game.events.once(Phaser.Core.Events.READY, () => {
    game.scene.add(meadowSceneKey, meadowScene);
    let activeMap: SessionSnapshot["map"] | undefined;
    const syncScene = () => {
      const { map } = session.getSnapshot();
      if (activeMap === map) {
        return;
      }
      activeMap = map;
      if (map === "meadow") {
        game.scene.start(meadowSceneKey);
        syncPause();
      } else {
        setAtEntrance(false);
        game.scene.stop(meadowSceneKey);
      }
    };
    unsubscribe = session.subscribe(syncScene);
    syncScene();
  });

  return {
    setPaused(value: boolean) {
      paused = value;
      syncPause();
    },
    destroy() {
      unsubscribe?.();
      game.destroy(true);
    },
  };
}
