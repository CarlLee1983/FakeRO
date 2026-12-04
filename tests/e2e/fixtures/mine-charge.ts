import Phaser from "phaser";
import { abandonedMine, mineBeetle, southBeetlesZoneId } from "../../../src/domain/mine";
import { HuntScene } from "../../../src/game/hunt-scene";
import { AssetLoadingScene } from "../../../src/game/load-assets";
import { assetTimeoutMs } from "../../../src/game/runtime-assets";
import { TouchInput } from "../../../src/game/touch-input";
import { GameSession } from "../../../src/session/game-session";

const settings = new URLSearchParams(location.search);
const crossing = settings.get("crossing");
const sliding = crossing === "slide-miss" || crossing === "slide-hit";
const withPillar = settings.has("pillar") || sliding;
const slideY = crossing === "slide-hit" ? 754.5 : 755.5;
const zone = abandonedMine.spawnZones.find(({ id }) => id === southBeetlesZoneId);
if (!zone) throw new Error("找不到入口礦甲蟲補生區");
const ground = {
  ...abandonedMine,
  // These sub-step contact samples use fixed player trajectories.
  playerMovementSpeed: 220,
  // Spawn next to the left pillar's lower corner, clear of its collision body.
  spawnZones: [
    {
      ...zone,
      kind: {
        ...mineBeetle,
        attackDistance: 0,
        movementDelayMs: Number.POSITIVE_INFINITY,
        // The collision cases exercise fixed paths after a guaranteed charge starts.
        attackPattern: {
          ...mineBeetle.attackPattern,
          trigger: {
            condition: { type: "chasing" as const },
            chancePerThousand: 1000,
            cooldownMs: 5000,
          },
        },
      },
      x: sliding ? 755 : crossing ? 775 : 470,
      y: sliding ? slideY - 9 : crossing ? 841 : 596,
      width: 100,
      height: 27,
      count: 1,
    },
  ],
  obstacles: withPillar ? abandonedMine.obstacles : [],
};

const session = new GameSession(undefined, { next: () => 0.5 });
session.dispatch({ type: "depart", groundId: ground.id });
const touch = new TouchInput();
const scene = new HuntScene(session, () => {}, touch);
const removeProbe = scene.installProbe();
const game = new Phaser.Game({
  type: Phaser.CANVAS,
  pixelArt: true,
  width: 960,
  height: 540,
  physics: { default: "arcade" },
  input: { keyboard: false },
  loader: { maxRetries: 0, timeout: assetTimeoutMs },
});

game.events.once(Phaser.Core.Events.DESTROY, () => removeProbe?.());
const assets = new AssetLoadingScene(({ type }) => {
  if (type === "failed") game.canvas.dataset.health = "素材載入失敗";
  if (type === "ready") queueMicrotask(setup);
});
game.events.once(Phaser.Core.Events.READY, () =>
  game.scene.add(assets.sys.settings.key, assets, true),
);

function setup() {
  game.scene.stop(assets);
  game.scene.add(scene.sys.settings.key, scene);
  game.scene.start(scene.sys.settings.key, ground);
  game.loop.sleep();

  let time = 0;
  function frame(ms: number) {
    time += ms;
    game.step(time, ms);
  }
  frame(17);
  const [player, beetle] = scene.physics.world.bodies;
  if (!player || !beetle) throw new Error("衝鋒對照需要角色和一隻礦甲蟲");
  player.reset(sliding ? 820 : crossing ? 840 : 523, sliding ? slideY : crossing ? 850 : 599);

  // Read the same HP text drawn in the HUD and the Arcade body used for collisions.
  const sample = () => {
    const health = scene.children.list
      .filter((child) => child instanceof Phaser.GameObjects.Container)
      .flatMap(({ list }) => list)
      .find((child) => child instanceof Phaser.GameObjects.Text && child.text.startsWith("生命 "));
    if (!(health instanceof Phaser.GameObjects.Text)) throw new Error("找不到生命 HUD");
    const canvas = game.canvas;
    canvas.dataset.health = health.text;
    canvas.dataset.beetleX = String(beetle.center.x);
    canvas.dataset.beetleY = String(beetle.center.y);
    canvas.dataset.playerY = String(player.center.y);
  };

  // Provoke the beetle with one hit so the fixture controls the player's path during the charge.
  document.querySelector("#windup")?.addEventListener("click", () => {
    touch.press("basicAttack");
    frame(17);
    // The first two steps already elapsed during setup and the player attack.
    for (let step = 0; step < 4; step += 1) frame(1000 / 60);
    if (!crossing) player.reset(579, 587);
    frame(800);
    sample();
  });
  document.querySelector("#settle")?.addEventListener("click", () => {
    if (sliding) {
      player.reset(crossing === "slide-miss" ? 807 : 808, 734);
      const speed = ground.playerMovementSpeed / Math.SQRT2;
      player.setVelocity(-speed, -speed);
      frame(1000 / 60);
    } else if (crossing) {
      player.reset(crossing === "miss" ? 778 : 781, 874);
      player.setVelocity(0, -ground.playerMovementSpeed);
      frame(1000 / 60);
    } else {
      frame(400);
    }
    sample();
  });
  document.querySelector("#hold")?.addEventListener("click", () => {
    frame(200);
    sample();
  });
  sample();
}
