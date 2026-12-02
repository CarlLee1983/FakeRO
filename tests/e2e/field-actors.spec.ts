import { expect, test } from "@playwright/test";
import { meadow, thornBee } from "../../src/domain/meadow";
import { abandonedMine, caveBat, mineBeetle } from "../../src/domain/mine";
import { clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { expectLiveMonster } from "./live-monster";
import { expectMonsterPoses } from "./monster-poses";

const hunts = [
  {
    monster: thornBee,
    ground: meadow,
    approach: { facing: "west", pattern: "dash" },
    route: [
      { x: 200, y: 405 },
      { x: 420, y: 405 },
      { x: 640, y: 405 },
      { x: 860, y: 405 },
      { x: 1080, y: 405 },
    ],
  },
  { monster: mineBeetle, ground: abandonedMine, route: [], approach: null },
  {
    monster: caveBat,
    ground: abandonedMine,
    approach: { facing: "south", pattern: "melee" },
    route: [
      { x: 580, y: 1080 },
      { x: 360, y: 1080 },
      { x: 360, y: 860 },
      { x: 360, y: 640 },
      { x: 360, y: 460 },
    ],
  },
];

function direction(delta: number): -1 | 0 | 1 {
  return delta < -6 ? -1 : delta > 6 ? 1 : 0;
}

for (const { name, viewport, hasTouch } of [
  { name: "桌面", viewport: { width: 960, height: 540 }, hasTouch: false },
  { name: "橫向觸控", viewport: { width: 844, height: 390 }, hasTouch: true },
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch });

    for (const { monster, ground, route, approach } of hunts) {
      test(`${monster.name}繪製四向行走與待機、出手、死亡各幀`, ({ page }) =>
        expectMonsterPoses(page, monster.id, hasTouch));

      test(`${ground.name}實際畫出${monster.name}`, async ({ page, context }, info) => {
        await pauseHuntClock(page);
        await page.addInitScript(() => {
          let seed = 1;
          Math.random = () => {
            seed = Math.imul(seed, 1664525) + 1013904223;
            return (seed >>> 0) / 2 ** 32;
          };
        });
        await page.goto("./?e2e");
        await page.clock.runFor(100);
        const depart = page.getByRole("button", { name: `出發前往${ground.name}` });
        if (hasTouch) await depart.tap();
        else await depart.click();
        await page.clock.runFor(100);

        const touch = hasTouch ? await context.newCDPSession(page) : undefined;
        const stick = page.getByRole("button", { name: "移動搖桿" });
        const box = touch && (await stick.boundingBox());
        const thumb = box && {
          x: Math.round(box.x + box.width / 2),
          y: Math.round(box.y + box.height / 2),
          id: 1,
        };
        const steer =
          touch && thumb && route.length && stickMove(page, touch, thumb, await stickRadius(stick));
        if (steer && touch && thumb) {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [thumb],
          });
        }
        for (const point of route) {
          const { world } = (await readHuntProbe(page)).player;
          const dx = point.x - world.x;
          const dy = point.y - world.y;
          const ms = Math.round((Math.hypot(dx, dy) * 1000) / ground.playerMovementSpeed);
          if (steer) {
            await steer({ x: direction(dx), y: direction(dy), ms });
          } else {
            await clickWorldPoint(page, ground, world, point);
            await page.clock.runFor(ms + 34);
          }
        }
        if (steer && touch) {
          await steer({ x: 0, y: 0, ms: 33 });
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }

        const { player, monsters } = await readHuntProbe(page);
        const candidates = monsters.filter(({ kind }) => kind === monster.id);
        const visibleMonster = candidates.find(
          ({ onScreen, canvas }) =>
            onScreen && canvas.x > 92 && canvas.x < 920 && canvas.y > 116 && canvas.y < 430,
        );
        if (!visibleMonster) {
          throw new Error(`畫面上沒有${monster.name}：${JSON.stringify({ player, candidates })}`);
        }

        await expectLiveMonster(page, visibleMonster);
        const path = info.outputPath(`${monster.id}.png`);
        await page.screenshot({ path });
        await info.attach(monster.id, { path, contentType: "image/png" });

        const sameMonster = async () => {
          const observed = (await readHuntProbe(page)).monsters.find(
            ({ id }) => id === visibleMonster.id,
          );
          if (!observed) throw new Error(`探針無法追蹤${monster.name} #${visibleMonster.id}`);
          return observed;
        };

        if (!approach) {
          expect(visibleMonster).toMatchObject({
            facing: "south",
            animation: { key: "idle", frame: 0 },
          });
          await page.clock.runFor(380);
          const breathing = await sameMonster();
          expect(breathing).toMatchObject({
            facing: "south",
            animation: { key: "idle", frame: 1 },
          });
          expect(breathing.world).toEqual(visibleMonster.world);
          await expectLiveMonster(page, breathing);
          return;
        }

        expect(visibleMonster).toMatchObject({
          facing: approach.facing,
          animation: { key: "move" },
        });
        let current = visibleMonster;
        for (let tick = 0; tick < 75 && !current.windup; tick += 1) {
          await page.clock.runFor(25);
          current = await sameMonster();
        }
        expect(current).toMatchObject({
          facing: approach.facing,
          animation: { key: "attack", frame: 0 },
          windup: { kind: approach.pattern },
        });

        for (let tick = 0; tick < 32 && current.windup; tick += 1) {
          await page.clock.runFor(25);
          current = await sameMonster();
        }
        expect(current).toMatchObject({
          facing: approach.facing,
          animation: { key: "attack", frame: 1 },
          windup: null,
        });
        await expectLiveMonster(page, current);
      });
    }
  });
}
