import Phaser from "phaser";
import { render } from "preact";
import {
  characterAttackIntervalMs,
  createCharacter,
  withCharacterStats,
} from "../../../src/domain/character";
import type { LootRng } from "../../../src/domain/hunt";
import { mineBladeS1, oreBeetleCard } from "../../../src/domain/items";
import type { Id } from "../../../src/domain/meadow";
import { abandonedMine, mineBeetle } from "../../../src/domain/mine";
import { HuntScene } from "../../../src/game/hunt-scene";
import { AssetLoadingScene } from "../../../src/game/load-assets";
import { assetTimeoutMs } from "../../../src/game/runtime-assets";
import { TouchInput } from "../../../src/game/touch-input";
import { GameSession } from "../../../src/session/game-session";
import { App } from "../../../src/ui/app";

const fixture = new URLSearchParams(location.search);
const full = fixture.has("full");
const equipmentIdsExhausted = full || fixture.has("mixed");
const fresh = createCharacter();
const character = withCharacterStats({
  ...fresh,
  stats: { str: 17, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  baseLevel: 15,
  jobLevel: 5,
  inventory: {
    ...fresh.inventory,
    cards: full ? { [oreBeetleCard.id]: Number.MAX_SAFE_INTEGER } : {},
    equipment: [
      ...fresh.inventory.equipment.filter(({ id }) => id === fresh.equipped.weapon),
      { id: 2, kindId: mineBladeS1.id, refine: 3, sockets: [null] },
    ],
  },
  equipped: { ...fresh.equipped, weapon: 2, armor: null },
  nextEquipmentId: equipmentIdsExhausted ? Number.MAX_SAFE_INTEGER : 3,
});
const session = new GameSession(
  {
    load: () => ({ status: "loaded", character }),
    write: () => true,
  },
  { next: () => 0 },
);
const arrival = { x: 800, y: 850 };
const ground = {
  ...abandonedMine,
  arrival,
  pickupRadius: 42,
  entrance: { x: 770, y: 820, width: 90, height: 60 },
  spawnZones: [
    { id: "pickup-card" as Id<"spawn-zone">, x: 842, y: 863 },
    { id: "pickup-blade" as Id<"spawn-zone">, x: 848, y: 850 },
  ].map(({ id, x, y }) => ({
    id,
    x: x - 10,
    y: y - 10,
    width: 40,
    height: 30,
    count: 1,
    kind: { ...mineBeetle, health: 1, wander: { ...mineBeetle.wander, speed: 0 } },
  })),
};
const loot: LootRng = {
  roll: ({ id }, { id: item }) => (item === (id === 0 ? oreBeetleCard.id : mineBladeS1.id) ? 0 : 1),
};
const touch = new TouchInput();

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
render(
  <App
    session={session}
    touch={touch}
    mountGame={(host, setAtEntrance, reportAssets) => {
      const scene = new HuntScene(session, setAtEntrance, touch, loot);
      const removeProbe = scene.installProbe();
      const game = new Phaser.Game({
        type: Phaser.CANVAS,
        pixelArt: true,
        parent: host,
        width: 960,
        height: 540,
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        physics: { default: "arcade" },
        input: { keyboard: false },
        loader: { maxRetries: 0, timeout: assetTimeoutMs },
      });

      let time = 0;
      const frame = (dt: number) => {
        time += dt;
        game.step(time, dt);
      };
      const assets = new AssetLoadingScene((status) => {
        if (status.type !== "ready") {
          reportAssets(status);
          return;
        }
        queueMicrotask(() => {
          game.scene.stop(assets);
          game.scene.add(scene.sys.settings.key, scene);
          game.scene.start(scene.sys.settings.key, ground);
          session.dispatch({ type: "depart", groundId: ground.id });
          game.loop.sleep();

          // Settle scene startup, then let each fixture control advance one rendered frame.
          frame(17);
          document.querySelector("#step")?.addEventListener("click", () => frame(17));
          document.querySelector("#double-step")?.addEventListener("click", () => frame(34));
          document.querySelector("#ready-attack")?.addEventListener("click", () => {
            const attackMs = characterAttackIntervalMs(character);
            for (let elapsed = 0; elapsed <= attackMs; elapsed += 1000 / 60) frame(17);
          });
          reportAssets({ type: "ready" });
          game.canvas.dataset.ready = "true";
        });
      });

      game.events.once(Phaser.Core.Events.READY, () =>
        game.scene.add(assets.sys.settings.key, assets, true),
      );

      return {
        setPaused() {},
        setTouchMode(value) {
          scene.setTouchMode(value);
        },
        destroy() {
          removeProbe?.();
          game.destroy(true);
        },
      };
    }}
  />,
  root,
);
