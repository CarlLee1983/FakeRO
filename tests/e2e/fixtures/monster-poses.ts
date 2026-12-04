import Phaser from "phaser";
import { HuntActor } from "../../../src/game/hunt-actor";
import { AssetLoadingScene } from "../../../src/game/load-assets";

const params = new URLSearchParams(location.search);
const kind = params.get("kind") ?? "";
const host = document.querySelector<HTMLElement>("#game");
const control = document.querySelector<HTMLButtonElement>("#step");
if (!host || !control) throw new Error("找不到怪物驗證介面");

const background = "#192923";
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: host,
  pixelArt: true,
  width: 960,
  height: 540,
  backgroundColor: background,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: "arcade" },
  audio: { disableWebAudio: true },
});

class PoseScene extends Phaser.Scene {
  create() {
    if (params.has("occlusion")) {
      const body = this.physics.add.image(480, 290, "__WHITE").setDisplaySize(1, 1);
      const actor = new HuntActor(this, kind, body);
      this.add.rectangle(480, 260, 96, 80, 0x00ff80).setDepth(300);
      control?.addEventListener("click", () => {
        actor.syncAnchor({ x: 480, y: control.value === "south" ? 310 : 290 });
        game.step(2, 1);
      });
      queueMicrotask(() => {
        game.loop.sleep();
        game.step(1, 1);
        host?.setAttribute("data-ready", "true");
      });
      return;
    }

    const body = this.physics.add.image(480, 300, "__WHITE").setDisplaySize(1, 1);
    let actor = new HuntActor(this, kind, body);
    let time = 0;
    const bindings = { south: { x: 0, y: 1 }, north: { x: 0, y: -1 } };
    let heading = bindings.south;
    let motion = { x: 0, y: 0 };
    const frame = (delta: number) => {
      time += delta;
      actor.update(time, motion);
      game.step(time, delta);
      host?.setAttribute("data-pose", JSON.stringify(actor.readPose()));
    };

    control?.addEventListener("click", () => {
      switch (control.value) {
        case "south":
        case "north":
          actor.destroy();
          body.enableBody(true, 480, 300, true, true);
          actor = new HuntActor(this, kind, body);
          heading = bindings[control.value];
          actor.windUp(heading);
          actor.cancelWindup();
          motion = { x: 0, y: 0 };
          time = Math.ceil(time / 760) * 760;
          frame(1);
          break;
        case "idle":
          frame(400);
          break;
        case "move":
          motion = heading;
          frame(1);
          break;
        case "stride":
          frame(90);
          break;
        case "east":
        case "west":
          motion = { x: control.value === "east" ? 1 : -1, y: 0 };
          frame(1);
          break;
        case "windup":
          motion = { x: 0, y: 0 };
          actor.windUp(heading);
          frame(1);
          break;
        case "contact":
          actor.release(time);
          frame(1);
          break;
        case "recovery":
          frame(100);
          break;
        case "death":
          actor.die(time, { x: 480, y: 300 });
          frame(1);
          break;
        case "collapse":
          frame(140);
          break;
      }
    });
    queueMicrotask(() => {
      game.loop.sleep();
      frame(1);
      host?.setAttribute("data-ready", "true");
    });
  }
}

const assets = new AssetLoadingScene(({ type }) => {
  if (type === "failed") host.dataset.ready = "failed";
  if (type === "ready")
    queueMicrotask(() => {
      game.scene.stop(assets);
      game.scene.add("pose", new PoseScene(), true);
    });
});
game.events.once(Phaser.Core.Events.READY, () =>
  game.scene.add(assets.sys.settings.key, assets, true),
);
