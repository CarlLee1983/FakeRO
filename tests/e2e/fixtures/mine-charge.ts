import Phaser from "phaser";
import { abandonedMine } from "../../../src/domain/mine";
import { HuntScene } from "../../../src/game/hunt-scene";
import { TouchInput } from "../../../src/game/touch-input";
import { GameSession } from "../../../src/session/game-session";

const withPillar = new URLSearchParams(location.search).has("pillar");
const [zone] = abandonedMine.spawnZones;
if (!zone) throw new Error("找不到入口礦甲蟲補生區");
const ground = {
  ...abandonedMine,
  // Spawn next to the left pillar's lower corner, clear of its collision body.
  spawnZones: [{ ...zone, x: 470, y: 596, width: 100, height: 27, count: 1 }],
  obstacles: withPillar ? abandonedMine.obstacles : [],
};

const session = new GameSession();
session.dispatch({ type: "depart", groundId: ground.id });
const scene = new HuntScene(session, () => {}, new TouchInput());
const game = new Phaser.Game({
  type: Phaser.CANVAS,
  width: 960,
  height: 540,
  physics: { default: "arcade" },
  input: { keyboard: false },
});

game.events.once(Phaser.Core.Events.READY, () => queueMicrotask(setup));

function setup() {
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
  player.reset(523, 599);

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
  };

  // A real keyboard press provokes the beetle. Keep setup and timing identical across both pages.
  document.querySelector("#windup")?.addEventListener("click", () => {
    frame(17);
    player.reset(579, 587);
    frame(800);
    sample();
  });
  document.querySelector("#settle")?.addEventListener("click", () => {
    frame(400);
    sample();
  });
  document.querySelector("#hold")?.addEventListener("click", () => {
    frame(200);
    sample();
  });
  sample();
}
