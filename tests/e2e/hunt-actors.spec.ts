import { expect, type Page, test } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { grassRat, type Point } from "../../src/domain/meadow";
import { saveCharacter } from "../../src/domain/save-format";
import { hudRegion } from "./hud-sampler";
import { clickCanvas, pointOnCanvas } from "./hunt-canvas";
import { type Leg, pauseHuntClock, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const headingCases = [
  { x: 1, y: 0, facing: "east" },
  { x: 1, y: 1, facing: "southeast" },
  { x: 0, y: 1, facing: "south" },
  { x: -1, y: 1, facing: "southwest" },
  { x: -1, y: 0, facing: "west" },
  { x: -1, y: -1, facing: "northwest" },
  { x: 0, y: -1, facing: "north" },
  { x: 1, y: -1, facing: "northeast" },
] as const;

function direction(delta: number): -1 | 0 | 1 {
  return delta < -6 ? -1 : delta > 6 ? 1 : 0;
}

const actorPixels = async (page: Page, anchor: Point) =>
  page.screenshot({
    scale: "css",
    clip: await hudRegion(page, anchor.x - 44, anchor.y - 66, 88, 78),
  });

for (const { name, viewport, hasTouch } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, hasTouch: false },
  { name: "橫向觸控", viewport: { width: 844, height: 390 }, hasTouch: true },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch });

    if (hasTouch) {
      test("角色在物理步進之間持續播放行走動畫，撞邊界後待機", async ({ page, context }) => {
        await pauseHuntClock(page);
        await page.goto("./?e2e");
        await page.clock.runFor(100);
        await page.getByRole("button", { name: "出發前往風車草原" }).tap();
        await page.clock.runFor(100);

        // 8 ms render frames exercise the gaps between Arcade's fixed 60 Hz physics steps.
        await page.evaluate(() => {
          window.requestAnimationFrame = (callback) =>
            window.setTimeout(() => callback(performance.now()), 8);
          window.cancelAnimationFrame = (id) => window.clearTimeout(id);
        });
        const stick = page.getByRole("button", { name: "移動搖桿" });
        const touch = await context.newCDPSession(page);
        const box = await stick.boundingBox();
        if (!box) throw new Error("找不到觸控搖桿");
        const thumb = {
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
          id: 1,
        };
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });

        const { player: start } = await readHuntProbe(page);
        const steer = stickMove(page, touch, thumb, await stickRadius(stick));
        await steer({ x: -1, y: 0, ms: 64 });
        let previous = await readHuntProbe(page);
        expect(previous.player.world.x).toBeLessThan(start.world.x);

        const walkCels = new Set<number>();
        let framesWithoutDisplacement = 0;
        for (let frame = 0; frame < 24; frame += 1) {
          await page.clock.runFor(8);
          const current = await readHuntProbe(page);
          expect(current.timeMs).toBeGreaterThan(previous.timeMs);
          expect(
            current.player.animation.key,
            JSON.stringify({ previous: previous.player, current: current.player }),
          ).toBe("move");
          expect(current.player.facing).toBe("west");
          expect(current.player.world.x).toBeLessThanOrEqual(previous.player.world.x);
          if (current.player.world.x === previous.player.world.x) framesWithoutDisplacement += 1;
          walkCels.add(current.player.animation.frame);
          previous = current;
        }
        expect(previous.player.world.x).toBeLessThan(start.world.x - 32);
        expect(framesWithoutDisplacement).toBeGreaterThan(0);
        expect(walkCels.size).toBeGreaterThan(1);

        await page.clock.runFor(960);
        const blocked = (await readHuntProbe(page)).player;
        expect(blocked.world.x).toBeCloseTo(13, 1);
        await page.clock.runFor(64);
        const stopped = (await readHuntProbe(page)).player;
        expect(stopped.world).toEqual(blocked.world);
        expect(stopped.animation.key).toBe("idle");
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      });
    }

    test("角色八向行走，草鼠四向移動，畫面與探針觀察同一場狩獵", async ({
      page,
      context,
    }, info) => {
      // Allow for frame-by-frame sampling on the hosted browser.
      test.setTimeout(120_000);
      await pauseHuntClock(page);
      await page.addInitScript(() => {
        let seed = 1;
        Math.random = () => {
          seed = Math.imul(seed, 1664525) + 1013904223;
          return (seed >>> 0) / 2 ** 32;
        };
      });
      const actorSave = saveCharacter({
        ...createCharacter(),
        stats: { str: 4, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
      });
      await page.addInitScript((stored) => {
        localStorage.setItem("fakero:save", stored);
      }, JSON.stringify(actorSave));
      await page.goto("./?e2e");
      await page.clock.runFor(100);
      const depart = page.getByRole("button", { name: "出發前往風車草原" });
      if (hasTouch) await depart.tap();
      else await depart.click();
      await page.clock.runFor(100);

      const stick = page.getByRole("button", { name: "移動搖桿" });
      const touch = hasTouch ? await context.newCDPSession(page) : undefined;
      const stickBox = hasTouch ? await stick.boundingBox() : undefined;
      const thumb = stickBox && {
        x: Math.round(stickBox.x + stickBox.width / 2),
        y: Math.round(stickBox.y + stickBox.height / 2),
        id: 1,
      };
      const moveStick = touch && thumb && stickMove(page, touch, thumb, await stickRadius(stick));
      if (touch && thumb) {
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
      }

      const move = async ({ x, y, ms }: Leg) => {
        if (moveStick) {
          await moveStick({ x, y, ms });
        } else {
          const { canvas } = (await readHuntProbe(page)).player;
          const from = await pointOnCanvas(page, canvas);
          const to = await pointOnCanvas(page, { x: canvas.x + x * 48, y: canvas.y + y * 48 });
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(to.x, to.y);
          await page.mouse.up();
          await page.clock.runFor(ms);
        }
      };
      const stand = async (ms: number) => {
        if (moveStick) await moveStick({ x: 0, y: 0, ms });
        else await page.clock.runFor(ms);
      };

      const start = await readHuntProbe(page);
      expect(start.player.animation.key).toBe("idle");
      const idle = await actorPixels(page, start.player.canvas);
      await stand(380);
      expect((await readHuntProbe(page)).player.animation).toEqual({ key: "idle", frame: 1 });
      expect(await actorPixels(page, start.player.canvas)).not.toEqual(idle);

      for (const { x, y, facing } of headingCases) {
        const before = await readHuntProbe(page);
        await move({ x, y, ms: 130 });
        const moving = (await readHuntProbe(page)).player;
        expect(moving.animation.key).toBe("move");
        expect(moving.facing).toBe(facing);
        expect(direction(moving.world.x - before.player.world.x)).toBe(x);
        expect(direction(moving.world.y - before.player.world.y)).toBe(y);
        if (facing === "southeast" || facing === "northwest") {
          await info.attach(`hero-${facing}`, {
            body: await actorPixels(page, moving.canvas),
            contentType: "image/png",
          });
        }
        await stand(360);
        expect((await readHuntProbe(page)).player.animation.key).toBe("idle");
      }

      // Sample moving grass rats twice per step; discard the mixed sample at a turn.
      const seen = new Set<string>();
      for (let tick = 0; tick < 48 && seen.size < 4; tick += 1) {
        await page.clock.runFor(132);
        const previous = await readHuntProbe(page);
        await page.clock.runFor(16);
        const current = await readHuntProbe(page);
        for (const rat of current.monsters) {
          if (rat.kind !== grassRat.id || rat.animation.key !== "move") continue;
          const before = previous.monsters.find(({ id }) => id === rat.id);
          if (before?.facing !== rat.facing || before.animation.key !== "move") continue;
          const dx = rat.world.x - before.world.x;
          const dy = rat.world.y - before.world.y;
          if (Math.hypot(dx, dy) < 0.25) continue;
          const facing =
            Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "east" : "west") : dy > 0 ? "south" : "north";
          expect(
            rat.facing,
            JSON.stringify({ id: rat.id, dx, dy, time: current.timeMs - previous.timeMs }),
          ).toBe(facing);
          seen.add(facing);
        }
      }
      expect(seen).toEqual(new Set(["north", "south", "east", "west"]));

      const nearestRat = async () => {
        const { player, monsters } = await readHuntProbe(page);
        const distance = ({ world }: { world: Point }) =>
          Math.hypot(world.x - player.world.x, world.y - player.world.y);
        const [rat] = monsters
          .filter(({ kind, world }) => kind === grassRat.id && world.x < 600 && world.y > 800)
          .sort((left, right) => distance(left) - distance(right));
        if (!rat) throw new Error("找不到草鼠");
        return { player, rat, distance: distance(rat) };
      };
      let nearby = await nearestRat();
      for (let stride = 0; stride < 25 && nearby.distance > 34; stride += 1) {
        const { player, rat } = nearby;
        await move({
          x: direction(rat.world.x - player.world.x),
          y: direction(rat.world.y - player.world.y),
          ms: 100,
        });
        nearby = await nearestRat();
      }
      await stand(hasTouch ? 35 : 85);
      nearby = await nearestRat();
      expect(nearby.distance).toBeLessThan(40);
      const target = nearby.rat.id;
      const ratIn = (snapshot: Awaited<ReturnType<typeof readHuntProbe>>) =>
        snapshot.monsters.find(({ id }) => id === target);
      const blade = page.getByRole("button", { name: "普攻" });
      if (touch) {
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await blade.tap();
      } else {
        await clickCanvas(page, nearby.rat.canvas);
      }
      await page.clock.runFor(32);
      const contact = await readHuntProbe(page);
      expect(contact.player.animation).toEqual({ key: "attack", frame: 0 });
      expect(ratIn(contact)?.windup).toBeNull();

      let defeated = ratIn(contact);
      if (defeated?.animation.key !== "death") {
        // Sample inside the player's contact cel, then observe successive attacks.
        await page.clock.runFor(125);
        expect((await readHuntProbe(page)).player.animation).toEqual({ key: "attack", frame: 1 });
        if (hasTouch) {
          for (let strike = 0; strike < 6 && defeated?.animation.key !== "death"; strike += 1) {
            await page.clock.runFor(1300);
            await blade.tap();
            await page.clock.runFor(32);
            defeated = ratIn(await readHuntProbe(page));
          }
        } else {
          for (let tick = 0; tick < 215 && defeated?.animation.key !== "death"; tick += 1) {
            await page.clock.runFor(32);
            defeated = ratIn(await readHuntProbe(page));
          }
        }
      }
      if (!defeated) throw new Error("找不到倒地草鼠");
      expect(defeated.animation).toEqual({ key: "death", frame: 0 });
      const cels = [await actorPixels(page, defeated.canvas)];
      let corpse = defeated;
      for (let index = 1; index < 3; index += 1) {
        // The clock may stop between renders. Sample every 16 ms so each cel is observed.
        for (let tick = 0; tick < 20 && corpse.animation.frame < index; tick += 1) {
          await page.clock.runFor(16);
          const next = ratIn(await readHuntProbe(page));
          if (!next) throw new Error("找不到倒地草鼠");
          expect(next.animation.key).toBe("death");
          corpse = next;
        }
        expect(corpse.animation).toEqual({ key: "death", frame: index });
        expect(corpse.world).toEqual(defeated.world);
        cels.push(await actorPixels(page, defeated.canvas));
      }
      expect(new Set(cels.map((cel) => cel.toString("base64"))).size).toBe(3);
      for (const [index, image] of cels.entries()) {
        await info.attach(`grass-rat-death-${index}`, { body: image, contentType: "image/png" });
      }

      if (!hasTouch) {
        // A living rat can walk across the corpse and legitimately receive the click.
        // Clear that target before checking that the corpse itself never receives a lock.
        let current = await readHuntProbe(page);
        const overlapping = current.monsters.find(
          ({ animation, world }) =>
            animation.key !== "death" &&
            Math.abs(world.x - defeated.world.x) <= 22 &&
            Math.abs(world.y - defeated.world.y) <= 20,
        );
        if (overlapping) {
          await clickCanvas(page, overlapping.canvas);
          await page.clock.runFor(1050);
          current = await readHuntProbe(page);
          expect(current.monsters.find(({ id }) => id === overlapping.id)?.animation.key).toBe(
            "death",
          );
        }
        const corpse = ratIn(current);
        if (!corpse) throw new Error("找不到倒地草鼠");
        await clickCanvas(page, corpse.canvas);
        await page.clock.runFor(240);
        const { player } = await readHuntProbe(page);
        expect(
          Math.hypot(player.world.x - defeated.world.x, player.world.y - defeated.world.y),
        ).toBeLessThan(2);
      }
    });
  });
}
