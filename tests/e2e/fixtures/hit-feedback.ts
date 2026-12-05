import Phaser from "phaser";
import { createCharacter } from "../../../src/domain/character";
import type { HuntGround } from "../../../src/domain/hunting-ground";
import { grassRat, type Id, meadow } from "../../../src/domain/meadow";
import { sunkenTemple, templePriest } from "../../../src/domain/temple";
import { HuntScene } from "../../../src/game/hunt-scene";
import { AssetLoadingScene } from "../../../src/game/load-assets";
import { TouchInput } from "../../../src/game/touch-input";
import { GameSession } from "../../../src/session/game-session";
import { rngForSeed } from "../../../src/session/session-rng";

const host = document.querySelector<HTMLElement>("#game");
if (!host) throw new Error("找不到遊戲容器");

const params = new URLSearchParams(location.search);
const recovery = params.has("recovery");
const seededCombat = params.has("seed");
const priest = params.has("priest");
const ground: HuntGround = priest
  ? {
      ...sunkenTemple,
      arrival: { x: 640, y: 560 },
      spawnZones: [
        {
          id: "stationary-priest" as Id<"spawn-zone">,
          x: 330,
          y: 540,
          width: 120,
          height: 60,
          count: 1,
          kind: { ...templePriest, wander: { ...templePriest.wander, speed: 0 } },
        },
      ],
    }
  : {
      ...meadow,
      arrival: { x: 415, y: 750 },
      respawn: { delayMs: 10_000, clearance: 12 },
      spawnZones: recovery
        ? []
        : seededCombat
          ? [
              {
                id: "steady-attacker" as Id<"spawn-zone">,
                x: 438,
                y: 740,
                width: 40,
                height: 30,
                count: 1,
                kind: {
                  ...grassRat,
                  health: 100,
                  temperament: "aggressive",
                  pursuit: { noticeRadius: 100, stopDistance: 40 },
                  stats: { ...grassRat.stats, agi: 25 },
                  wander: undefined,
                },
              },
            ]
          : [
              // Keep this rat in basic attack range and outside its melee range so the
              // rat stays in place while sampling the hit flash.
              { id: "sturdy-rat", x: 461, health: 70, respawnDelayMs: 10_000 },
              { id: "fragile-rat", x: 359, health: 7, respawnDelayMs: 205 },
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
                movementDelayMs: Number.POSITIVE_INFINITY,
              },
            })),
    };

const session = new GameSession(
  recovery
    ? {
        load: () => ({
          status: "loaded",
          character: {
            ...createCharacter(),
            jobLevel: 4,
            skills: { ...createCharacter().skills, basic: 3 },
          },
        }),
        write: () => true,
      }
    : undefined,
  seededCombat ? rngForSeed(params.get("seed")) : { next: () => 0.5 },
);
if (seededCombat) {
  const { stats } = session.getSnapshot().character;
  session.dispatch({ type: "allocate-stats", stats: { ...stats, luk: 20 } });
}
if (recovery) {
  session.dispatch({ type: "depart", groundId: ground.id });
  session.dispatch({
    type: "hunt-events",
    events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
    remainingSp: 1,
  });
  session.dispatch({ type: "return-to-save-point" });
}
if (params.get("agi") === "20") {
  const { stats } = session.getSnapshot().character;
  session.dispatch({ type: "allocate-stats", stats: { ...stats, agi: 20 } });
}
const touch = new TouchInput();
const scene = new HuntScene(session, () => {}, touch, { roll: () => 0 });
const removeProbe = scene.installProbe();
const game = new Phaser.Game({
  type: params.has("canvas") ? Phaser.CANVAS : Phaser.AUTO,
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
  scene.setTouchMode(!priest);
  start();

  document.querySelector("#sit")?.addEventListener("click", () => touch.press("toggleSitting"));
  document.querySelector("#hold")?.addEventListener("click", () => {
    touch.basicAttackHeld = true;
  });
  document.querySelector("#basic")?.addEventListener("click", () => touch.press("basicAttack"));
  document.querySelector("#approach")?.addEventListener("click", () => {
    touch.movement = { x: 1, y: 0 };
    setTimeout(() => {
      touch.movement = { x: 0, y: 0 };
    }, 75);
  });
  document.querySelector("#approach-fragile")?.addEventListener("click", () => {
    touch.movement = { x: -1, y: 0 };
    setTimeout(() => {
      touch.movement = { x: 0, y: 0 };
    }, 165);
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
