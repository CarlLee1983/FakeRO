import Phaser from "phaser";
import type { GameSession, SessionSnapshot } from "../session/game-session";
import { MeadowScene, meadowSceneKey } from "./meadow-scene";

export function createGame(
  parent: HTMLElement,
  session: GameSession,
  setAtEntrance: (value: boolean) => void,
): () => void {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 960,
    height: 540,
    backgroundColor: "#18251e",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: "arcade" },
  });

  let unsubscribe: (() => void) | undefined;
  game.events.once(Phaser.Core.Events.READY, () => {
    game.scene.add(meadowSceneKey, new MeadowScene(session, setAtEntrance));
    let activeMap: SessionSnapshot["map"] | undefined;
    const syncScene = () => {
      const { map } = session.getSnapshot();
      if (activeMap === map) {
        return;
      }
      activeMap = map;
      if (map === "meadow") {
        game.scene.start(meadowSceneKey);
      } else {
        setAtEntrance(false);
        game.scene.stop(meadowSceneKey);
      }
    };
    unsubscribe = session.subscribe(syncScene);
    syncScene();
  });

  return () => {
    unsubscribe?.();
    game.destroy(true);
  };
}
