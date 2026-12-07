import { expect, type Page } from "@playwright/test";
import {
  ironShieldS1,
  leatherArmorS1,
  mineBladeS1,
  oreBeetleCard,
  redPotion,
  straightSword,
} from "../../src/domain/items";
import type { MonsterDefinition, Point } from "../../src/domain/meadow";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { sunkenTemple, templeGatekeeper, templePriest, tideGuard } from "../../src/domain/temple";
import { huntCameraBorderPx } from "../../src/game/hunt-camera";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint, pointOnCanvas, worldToLogicalCanvas } from "./hunt-canvas";
import { type Leg, pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { expectLiveMonster } from "./live-monster";
import { installCharacterSave, starterSave } from "./saved-character";
import { templeTouchControls } from "./temple-playthrough";

const save = {
  ...starterSave,
  baseLevel: 16,
  baseExperience: 0,
  jobLevel: 4,
  jobExperience: 0,
  stats: { str: 17, agi: 6, vit: 14, int: 1, dex: 10, luk: 1 },
  money: 0,
  equipped: { ...starterSave.equipped, weapon: 1, armor: 2, shield: 3 },
  nextEquipmentId: 4,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 10 },
    cards: {},
    equipment: [
      { id: 1, kindId: mineBladeS1.id, refine: 3, sockets: [null] },
      { id: 2, kindId: leatherArmorS1.id, refine: 3, sockets: [null] },
      { id: 3, kindId: ironShieldS1.id, refine: 0, sockets: [oreBeetleCard.id] },
    ],
  },
} satisfies CharacterSaveV4;

const mineSave = {
  ...save,
  inventory: {
    ...save.inventory,
    equipment: save.inventory.equipment.map((item) =>
      item.id === save.equipped.weapon
        ? { ...item, kindId: straightSword.id, refine: 0, sockets: [] }
        : item,
    ),
  },
} satisfies CharacterSaveV4;

const scenarios = [
  { ground: abandonedMine, kind: mineBeetle, home: { x: 800, y: 850 }, approach: [] },
  {
    ground: sunkenTemple,
    kind: tideGuard,
    home: { x: 800, y: 860 },
    approach: [
      { x: 935, y: 1080 },
      { x: 935, y: 920 },
    ],
  },
  {
    ground: sunkenTemple,
    kind: templePriest,
    home: { x: 360, y: 860 },
    approach: [
      { x: 660, y: 1080 },
      { x: 365, y: 1080 },
    ],
  },
  {
    ground: sunkenTemple,
    kind: templeGatekeeper,
    home: { x: 800, y: 230 },
    approach: [935, 745, 555, 345].map((y) => ({ x: 800, y })),
  },
];

type Snapshot = Awaited<ReturnType<typeof readHuntProbe>>;
type Monster = Snapshot["monsters"][number];

function displacement(from: Point, to: Point): Point {
  return { x: to.x - from.x, y: to.y - from.y };
}

function facing({ x, y }: Point) {
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? "east" : "west") : y > 0 ? "south" : "north";
}

function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function steer(a: Point, b: Point, speed: number): Leg {
  const { x, y } = displacement(a, b);
  const axis = (delta: number) => (delta < -4 ? -1 : delta > 4 ? 1 : 0);
  return { x: axis(x), y: axis(y), ms: Math.min(120, (Math.hypot(x, y) / speed) * 1000) };
}

function visible(
  { onScreen, canvas, world: position }: Monster,
  world: { width: number; height: number },
) {
  const pad = huntCameraBorderPx;
  const spriteMargin = 64;
  return (
    onScreen &&
    position.x > pad + spriteMargin &&
    position.x < world.width - pad - spriteMargin &&
    position.y > pad + spriteMargin &&
    position.y < world.height - pad - spriteMargin &&
    canvas.x > 95 &&
    canvas.x < 865 &&
    canvas.y > 120 &&
    canvas.y < 430
  );
}

async function observePoses(
  page: Page,
  kind: MonsterDefinition,
  home: Point,
  world: { width: number; height: number },
  fallenMatch: number,
  mobile: boolean,
) {
  const initial = await readHuntProbe(page);
  const [subject] = initial.monsters
    .filter((monster) => monster.kind === kind.id)
    .sort((left, right) => distance(home, left.world) - distance(home, right.world));
  if (!subject) throw new Error(`找不到 ${kind.name}`);

  const states = new Set<string>();
  expect(subject.animation).toEqual({ key: "idle", frame: 0 });
  states.add("idle");
  let previous = subject;
  let lastWindup: Monster["windup"] = null;
  let fallen: { monster: Monster; timeMs: number } | undefined;
  const last = (frame: Snapshot) => {
    const monster = frame.monsters.find(({ id }) => id === subject.id);
    if (!monster) throw new Error(`找不到 ${kind.name} #${subject.id}`);
    return monster;
  };

  async function observe() {
    const frame = await readHuntProbe(page);
    const monster = last(frame);
    const delta = displacement(previous.world, monster.world);
    const stableDirection =
      Math.hypot(delta.x, delta.y) > 0.4 && Math.abs(Math.abs(delta.x) - Math.abs(delta.y)) > 0.2;
    const sample = visible(monster, world) && !monster.flashing;
    // Nearby actors and fractional mobile scaling can obscure samples from the active
    // temple fighters. Their idle pixels are checked here, and their cels in temple-actors.
    const clear = [frame.player, ...frame.monsters.filter(({ id }) => id !== monster.id)].every(
      (actor) => distance(actor.world, monster.world) >= 54,
    );
    const samplePixels = !mobile && ((kind !== tideGuard && kind !== templeGatekeeper) || clear);
    const { animation, windup } = monster;
    if (windup) lastWindup = windup;
    if (
      sample &&
      animation.key === "idle" &&
      previous.animation.key === "idle" &&
      Math.hypot(delta.x, delta.y) < 0.01 &&
      !states.has("idle-pixels")
    ) {
      if (!mobile) await expectLiveMonster(page, monster);
      states.add("idle-pixels");
    }
    if (
      sample &&
      stableDirection &&
      animation.key === "move" &&
      previous.animation.key === "move" &&
      !states.has("move")
    ) {
      expect(monster.facing, "移動朝向隨同一隻怪物的世界座標位移").toBe(facing(delta));
      if (samplePixels) await expectLiveMonster(page, monster);
      states.add("move");
    }
    if (windup && !states.has("windup")) {
      const pattern = kind.attackPattern.type;
      expect([pattern, ...(kind === templeGatekeeper ? ["sweep"] : [])]).toContain(windup.kind);
      expect(monster.facing, "前搖朝向鎖定目標").toBe(facing(windup.facing));
      expect(animation).toEqual({ key: "attack", frame: 0 });
      states.add("windup");
    }
    if (
      sample &&
      !windup &&
      (lastWindup || kind === tideGuard) &&
      animation.key === "attack" &&
      animation.frame === 1 &&
      !states.has("attack")
    ) {
      if (lastWindup) {
        expect(monster.facing, "出手仍朝向前搖鎖定的方向").toBe(facing(lastWindup.facing));
      }
      if (samplePixels) await expectLiveMonster(page, monster);
      states.add("attack");
    }
    if (animation.key === "death") {
      expect(monster.facing).toBe(fallen?.monster.facing ?? previous.facing);
      fallen ??= { monster, timeMs: frame.timeMs };
      expect(monster.world).toEqual(fallen.monster.world);
      expect(windup).toBeNull();
      states.add(`death-${animation.frame}`);
      // The boss's defeat notice draws across its sprite while rising.
      const noticeCleared = kind !== templeGatekeeper || frame.timeMs - fallen.timeMs > 1800;
      // Nearby priests can still be firing through the corpse as the killing hit resolves.
      const hitFeedbackCleared =
        kind !== templePriest || !frame.damageNumbers.some(({ target }) => target === monster.id);
      if (
        sample &&
        animation.frame === 2 &&
        noticeCleared &&
        hitFeedbackCleared &&
        !states.has("fallen")
      ) {
        if (samplePixels) {
          // South hunts with camera border can tint a few lower corpse pixels.
          await expectLiveMonster(page, monster, undefined, fallenMatch);
        }
        states.add("fallen");
      }
    }
    previous = monster;
    return { frame, monster };
  }

  return { states, observe };
}

for (const { viewport, mobile } of [
  { viewport: { width: 960, height: 540 }, mobile: false },
  { viewport: { width: 844, height: 390 }, mobile: true },
]) {
  test.describe(mobile ? "橫向觸控" : "桌面", () => {
    test.use({ viewport, isMobile: mobile, hasTouch: mobile, locale: "zh-TW" });

    for (const { ground, kind, home, approach } of scenarios) {
      test(`${kind.name}在實際狩獵中待機、移動、出手與倒下`, async ({ page, context }) => {
        test.setTimeout(90_000);
        if (mobile) {
          await page.addInitScript(() => {
            const query = window.matchMedia.bind(window);
            window.matchMedia = (media) => {
              const result = query(media);
              if (media === "(pointer: coarse)") {
                Object.defineProperty(result, "matches", { value: true });
              }
              return result;
            };
          });
        }
        await pauseHuntClock(page);
        const character =
          kind === templeGatekeeper
            ? {
                ...save,
                baseLevel: 26,
                stats: { ...save.stats, str: 30, agi: 5, vit: 13, dex: 22 },
              }
            : kind === mineBeetle
              ? mineSave
              : save;
        await installCharacterSave(page, character);
        await page.goto("./?e2e&seed=7");
        await page.clock.runFor(500);
        const depart = page.getByRole("button", { name: `出發前往${ground.name}`, exact: true });
        if (mobile) await depart.tap();
        else await depart.click();
        await page.clock.runFor(100);

        const speed = ground.playerMovementSpeed;
        const controls = mobile ? await templeTouchControls(page, context) : undefined;
        const { states, observe } = await observePoses(
          page,
          kind,
          home,
          ground.world,
          0.15,
          mobile,
        );
        let current = await observe();
        const tick = async (ms: number) => {
          for (let left = ms; left > 0; left -= 32) {
            await page.clock.runFor(Math.min(32, left));
            current = await observe();
          }
        };

        if (kind === templePriest) {
          // At the entrance the priest wanders off the left edge of the camera.
          // Observe it from outside casting range before following the approach.
          if (controls) {
            await controls.move({ x: 0, y: -1, ms: 530 });
            await controls.move({ x: -1, y: 0, ms: 540 });
            current = await observe();
          } else {
            await clickWorldPoint(page, ground, current.frame.player.world, { x: 685, y: 967 });
            await tick(800);
          }
          for (let waited = 0; waited < 4000 && !states.has("move"); waited += 64) {
            await tick(64);
          }
          expect(states.has("move"), "先看到祭司巡邏，再走入施法範圍").toBe(true);
          if (controls) {
            await controls.move({ x: 0, y: 1, ms: 530 });
            current = await observe();
          } else {
            await clickWorldPoint(page, ground, current.frame.player.world, { x: 685, y: 1080 });
            await tick(600);
          }
        }

        if (kind === mineBeetle) await tick(3600);
        for (const [index, point] of approach.entries()) {
          const player = current.frame.player.world;
          if (controls) {
            const leg = steer(player, point, speed);
            await controls.move({
              ...leg,
              ms: Math.round((distance(player, point) / speed) * 1000),
            });
            current = await observe();
          } else {
            await clickWorldPoint(page, ground, player, point);
            await tick(Math.ceil((distance(player, point) / speed) * 1000) + 50);
          }
          if (kind === templePriest && index === 0) await tick(3800);
        }

        if (kind === templePriest) {
          // Observe a cast from range so the hero and their damage number cannot cover the priest.
          const { player } = current.frame;
          const hold = mobile ? { x: 480, y: 1000 } : { x: 400, y: 945 };
          if (controls) await controls.move(steer(player.world, hold, speed));
          else await clickWorldPoint(page, ground, player.world, hold);
          await tick(mobile ? 3200 : 1600);
          const { trigger, windupMs } = templePriest.attackPattern;
          const castWindowMs = trigger.cooldownMs + windupMs + 1200;
          for (let left = castWindowMs; left > 0 && !states.has("attack"); left -= 32) {
            await tick(32);
          }
          if (!mobile) {
            expect(states.has("attack"), "祭司在角色近身之前出手").toBe(true);
          }
        }

        // Dragging always issues a ground move, even if a beetle overlaps the endpoint.
        const dragTo = async (player: Snapshot["player"], destination: Point) => {
          const from = await pointOnCanvas(page, player.canvas);
          const to = await pointOnCanvas(
            page,
            worldToLogicalCanvas(ground.world, player.world, destination),
          );
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          try {
            await page.mouse.move(to.x, to.y);
          } finally {
            await page.mouse.up();
          }
        };
        if (kind === mineBeetle && !mobile) {
          // Approach from the side so the hero cannot cover the beetle's first chase cel.
          const { player } = current.frame;
          const beetle = current.monster.world;
          const flank = { x: beetle.x + 105, y: beetle.y };
          await dragTo(player, flank);
          await tick(Math.ceil((distance(player.world, flank) / speed) * 1000) + 50);
        }
        if (kind === tideGuard && !mobile) {
          // Move inside the guard's melee reach before locking an attack with the longer-ranged sword.
          const guard = current.monster.world;
          await dragTo(current.frame.player, { x: guard.x + 24, y: guard.y });
          for (
            let left = tideGuard.attackIntervalMs + 1500;
            left > 0 && !states.has("attack");
            left -= 32
          ) {
            await tick(32);
          }
          expect(states.has("attack"), "先走進潮衛的普攻範圍，等潮衛出手").toBe(true);
        }
        let sidestepped = false;
        let locked = false;
        let clearedCorpse = false;
        for (let step = 0; step < 590 && !states.has("fallen"); step += 1) {
          const {
            frame: { player, healthRatio },
            monster,
          } = current;
          if (monster.animation.key === "death") {
            // Step beside the fallen sprite so the hero cannot cover its final cel.
            if (!clearedCorpse) {
              clearedCorpse = true;
              const x = player.world.x >= monster.world.x ? 1 : -1;
              if (controls) await controls.move({ x, y: 0, ms: 95 });
              else
                await clickWorldPoint(page, ground, player.world, {
                  x: player.world.x + x * 65,
                  y: player.world.y,
                });
            }
            await tick(32);
          } else if (healthRatio < 0.55) {
            if (controls) await controls.potion();
            else await page.keyboard.press("F1");
            await tick(32);
          } else if (
            !sidestepped &&
            ((kind === tideGuard && monster.animation.key === "attack") ||
              (kind === mineBeetle && monster.windup?.kind === "charge"))
          ) {
            sidestepped = true;
            locked = false;
            if (monster.windup?.kind === "charge") {
              const { x, y } = monster.windup.facing;
              const side = player.world.y + x * 72 < abandonedMine.entrance.y - 20 ? 1 : -1;
              if (controls) {
                // Side-step the locked charge so auto-attacks cannot end it at close range.
                const dodge: Pick<Leg, "x" | "y"> =
                  Math.abs(x) >= Math.abs(y)
                    ? { x: 0, y: x * side >= 0 ? 1 : -1 }
                    : { x: y * side >= 0 ? -1 : 1, y: 0 };
                await controls.move({ ...dodge, ms: 325 });
              } else {
                await dragTo(player, {
                  x: player.world.x - y * 72 * side,
                  y: player.world.y + x * 72 * side,
                });
              }
            } else if (controls) {
              await controls.move({ x: 1, y: 0, ms: 325 });
            } else {
              await clickWorldPoint(page, ground, player.world, {
                x: player.world.x + 72,
                y: player.world.y,
              });
            }
            await tick(controls ? 32 : 360);
          } else if (!states.has("attack") && monster.injured) {
            // Keep the beetle chasing in its charge trigger range after the first hit.
            const separation = distance(player.world, monster.world);
            if (
              kind === mineBeetle &&
              !states.has("windup") &&
              (locked || separation < 80 || separation > 125)
            ) {
              // Stay north of the safe entrance, where the charge cannot start.
              const { x, y } = monster.world;
              const destination = [
                { x: x - 105, y },
                { x: x + 105, y },
                { x, y: y - 105 },
                { x, y: y + 105 },
              ]
                .filter(({ y }) => y > 740 && y < abandonedMine.entrance.y - 20)
                .sort(
                  (left, right) => distance(player.world, left) - distance(player.world, right),
                )[0];
              if (!destination) throw new Error("找不到礦坑入口外的直衝距離");
              if (controls) {
                await controls.move(steer(player.world, destination, speed));
                current = await observe();
              } else {
                await dragTo(player, destination);
                locked = false;
              }
            } else if (locked && !controls) {
              await clickWorldPoint(page, ground, player.world, player.world);
              locked = false;
            }
            await tick(32);
          } else if (controls && distance(player.world, monster.world) > 44) {
            await controls.move(steer(player.world, monster.world, speed));
            current = await observe();
          } else if (controls) {
            await controls.attack(32);
            current = await observe();
          } else {
            if (!locked || step % 30 === 0) {
              await clickCanvas(page, monster.canvas);
              locked = true;
            }
            await tick(32);
          }
        }
        expect(
          [...states].sort(),
          JSON.stringify({ player: current.frame.player.world, monster: current.monster }),
        ).toEqual([
          "attack",
          "death-0",
          "death-1",
          "death-2",
          "fallen",
          "idle",
          "idle-pixels",
          "move",
          ...(kind === tideGuard ? [] : ["windup"]),
        ]);
      });
    }
  });
}
