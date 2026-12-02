import Phaser from "phaser";
import type { HuntGround } from "../../../src/domain/hunting-ground";
import { grassRat, type Id, meadow } from "../../../src/domain/meadow";
import { HuntScene } from "../../../src/game/hunt-scene";
import { AssetLoadingScene } from "../../../src/game/load-assets";
import { TouchInput } from "../../../src/game/touch-input";
import { GameSession } from "../../../src/session/game-session";

const host = document.querySelector<HTMLElement>("#game");
if (!host) throw new Error("找不到遊戲容器");

const ground: HuntGround = {
  ...meadow,
  arrival: { x: 415, y: 750 },
  respawn: { delayMs: 10_000, clearance: 12 },
  spawnZones: [
    // Keep this rat in basic attack range and outside its melee range so the
    // windup overlay does not color the silhouette pixels being sampled.
    { id: "sturdy-rat", x: 461, health: 70, respawnDelayMs: 10_000 },
    { id: "fragile-rat", x: 359, health: 12, respawnDelayMs: 205 },
  ].map(({ id, x, health, respawnDelayMs }) => ({
    id: id as Id<"spawn-zone">,
    x: x - 10,
    y: 740,
    width: 40,
    height: 30,
    count: 1,
    respawnDelayMs,
    kind: {
      ...grassRat,
      health,
      wander: { ...grassRat.wander, speed: 0 },
      pursuit: { ...grassRat.pursuit, speed: 0 },
    },
  })),
};

const session = new GameSession();
const touch = new TouchInput();
const scene = new HuntScene(session, () => {}, touch, { roll: () => 0 });
const removeProbe = scene.installProbe();
const game = new Phaser.Game({
  type: new URLSearchParams(location.search).has("canvas") ? Phaser.CANVAS : Phaser.AUTO,
  parent: host,
  width: 960,
  height: 540,
  backgroundColor: "#18251e",
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: "arcade" },
  input: { keyboard: false },
});

const huntKey = scene.sys.settings.key;
const start = () => {
  session.dispatch({ type: "depart", groundId: ground.id });
  game.scene.start(huntKey, ground);
};

const assets = new AssetLoadingScene(({ type }) => {
  if (type === "failed") host.dataset.ready = "failed";
  if (type !== "ready") return;
  game.scene.add(huntKey, scene);
  game.scene.stop(assets);
  scene.setTouchMode(true);
  start();

  document.querySelector("#basic")?.addEventListener("click", () => touch.press("basicAttack"));
  document.querySelector("#spin")?.addEventListener("click", () => touch.press("spinAttack"));
  document.querySelector("#combo")?.addEventListener("click", () => {
    touch.press("basicAttack");
    touch.press("spinAttack");
  });
  document.querySelector("#approach")?.addEventListener("click", () => {
    touch.movement = { x: 1, y: 0 };
    setTimeout(() => {
      touch.movement = { x: 0, y: 0 };
    }, 75);
  });
  document.querySelector("#exit")?.addEventListener("click", () => {
    session.dispatch({ type: "return-to-town" });
    game.scene.stop(huntKey);
  });
  document.querySelector("#start")?.addEventListener("click", start);
  host.dataset.ready = "true";
});

game.events.once(Phaser.Core.Events.DESTROY, () => removeProbe?.());
game.events.once(Phaser.Core.Events.READY, () =>
  game.scene.add(assets.sys.settings.key, assets, true),
);
