import Phaser from "phaser";
import { sunkenTemple, templeGatekeeper } from "../../../src/domain/temple";
import { HuntScene } from "../../../src/game/hunt-scene";
import { AssetLoadingScene } from "../../../src/game/load-assets";
import { assetTimeoutMs } from "../../../src/game/runtime-assets";
import { TouchInput } from "../../../src/game/touch-input";
import { GameSession } from "../../../src/session/game-session";

const hall = sunkenTemple.spawnZones.find(({ kind }) => kind.id === templeGatekeeper.id);
if (!hall) throw new Error("找不到守門者補生區");
const acrossHud = new URLSearchParams(location.search).has("across-hud");
const ground = {
  ...sunkenTemple,
  arrival: acrossHud ? { x: 750, y: 25 } : { x: 875, y: 210 },
  // Keep the caster in place so the same floor pixels can be read in every phase.
  spawnZones: [
    { ...hall, kind: { ...templeGatekeeper, movementDelayMs: Number.POSITIVE_INFINITY } },
  ],
};

const host = document.querySelector<HTMLElement>("#game");
if (!host) throw new Error("找不到遊戲容器");
// Let the first beam fade before the sweep can tint the same floor pixels.
const rolls = [0.02, 0.5, 0.5].values();
const session = new GameSession(undefined, { next: () => rolls.next().value ?? 0.02 });
const scene = new HuntScene(session, () => {}, new TouchInput());

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: host,
  pixelArt: true,
  width: 960,
  height: 540,
  backgroundColor: "#18251e",
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: "arcade" },
  input: { keyboard: false },
  loader: { maxRetries: 0, timeout: assetTimeoutMs },
});
const assets = new AssetLoadingScene(({ type }) => {
  if (type === "failed") host.dataset.ready = "failed";
  if (type !== "ready") return;
  // Start the hunt outside the asset scene's current tick, with its first physics step pending.
  queueMicrotask(() => {
    game.loop.sleep();
    game.scene.stop(assets);
    game.scene.add(scene.sys.settings.key, scene);
    game.scene.start(scene.sys.settings.key, ground);
    // Overlay pixels are calibrated against the legacy world-aligned camera clamp.
    scene.cameras.main.setBounds(0, 0, ground.world.width, ground.world.height);
    session.dispatch({ type: "depart", groundId: ground.id });

    let time = 0;
    const frameMs = 1000 / 60;
    game.step(time, 0);
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-frames]")) {
      button.addEventListener("click", () => {
        for (let frame = 0; frame < Number(button.dataset.frames); frame += 1) {
          time += frameMs;
          game.step(time, frameMs);
        }
      });
    }
    host.dataset.ready = "true";
  });
});
game.events.once(Phaser.Core.Events.READY, () =>
  game.scene.add(assets.sys.settings.key, assets, true),
);
