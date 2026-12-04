import { expect, test } from "@playwright/test";
import { basicAttack } from "../../src/domain/hunt";
import { grassRat, meadow, thornBee } from "../../src/domain/meadow";
import { abandonedMine, caveBat, mineBeetle } from "../../src/domain/mine";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { type Move, pauseHuntClock, stickMove, stickRadius } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { expectLiveMonster } from "./live-monster";
import { expectMonsterOcclusion, expectMonsterPoses } from "./monster-poses";

test("草鼠依腳底位置被障礙物遮住或出現在前方", ({ page }) =>
  expectMonsterOcclusion(page, grassRat.id));

const hunts = [
  {
    monster: thornBee,
    ground: meadow,
    damage: 7,
    approach: "dash",
    route: [
      { x: 200, y: 405 },
      { x: 420, y: 405 },
      { x: 640, y: 405 },
      { x: 860, y: 405 },
      { x: 1080, y: 405 },
      { x: 1220, y: 425 },
      { x: 1300, y: 500 },
    ],
  },
  {
    monster: mineBeetle,
    ground: abandonedMine,
    damage: 12,
    route: [{ x: 800, y: 920 }],
    approach: null,
  },
  {
    monster: caveBat,
    ground: abandonedMine,
    damage: 8,
    approach: "melee",
    route: [
      { x: 580, y: 1080 },
      { x: 360, y: 1080 },
      { x: 360, y: 860 },
      { x: 360, y: 640 },
      { x: 360, y: 530 },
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

    for (const { monster, ground, damage, route, approach } of hunts) {
      test(`${monster.name}繪製四向行走與待機、出手、死亡各幀`, ({ page }) =>
        expectMonsterPoses(page, monster.id, hasTouch));

      test(`${ground.name}實際畫出${monster.name}`, async ({ page, context }, info) => {
        test.setTimeout(60_000);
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
        const withStick =
          touch && thumb
            ? async (use: (steer: Move) => Promise<void>) => {
                const steer = stickMove(page, touch, thumb, await stickRadius(stick));
                await touch.send("Input.dispatchTouchEvent", {
                  type: "touchStart",
                  touchPoints: [thumb],
                });
                await use(steer);
                await steer({ x: 0, y: 0, ms: 33 });
                await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
              }
            : undefined;

        const walkRoute = async (steer?: Move) => {
          for (const point of route) {
            const { world } = (await readHuntProbe(page)).player;
            const dx = point.x - world.x;
            const dy = point.y - world.y;
            const ms = Math.round((Math.hypot(dx, dy) * 1000) / ground.playerMovementSpeed);
            if (steer) {
              const duration = (distance: number) =>
                Math.round((Math.abs(distance) * 1000) / ground.playerMovementSpeed);
              if (direction(dx)) await steer({ x: direction(dx), y: 0, ms: duration(dx) });
              if (direction(dy)) await steer({ x: 0, y: direction(dy), ms: duration(dy) });
            } else {
              await clickWorldPoint(page, ground, world, point);
              await page.clock.runFor(ms + 34);
            }
          }
        };
        if (route.length && withStick) await withStick(walkRoute);
        else await walkRoute();

        const { player, monsters } = await readHuntProbe(page);
        const candidates = monsters.filter(({ kind }) => kind === monster.id);
        const visibleMonster = candidates.find(
          ({ onScreen, canvas }) =>
            onScreen && canvas.x > 92 && canvas.x < 920 && canvas.y > 116 && canvas.y < 430,
        );
        if (!visibleMonster) {
          throw new Error(`畫面上沒有${monster.name}：${JSON.stringify({ player, candidates })}`);
        }

        let initialPose = visibleMonster;
        if (monster.id === thornBee.id) {
          // Wait for a stationary cel before comparing pixels on the scaled touch canvas.
          for (let step = 0; step < 38 && initialPose.animation.key === "move"; step += 1) {
            await page.clock.runFor(200);
            const frame = await readHuntProbe(page);
            initialPose = frame.monsters.find(({ id }) => id === visibleMonster.id) ?? initialPose;
          }
          expect(initialPose.animation.key).toBe("idle");
        }
        await expectLiveMonster(page, initialPose);
        const path = info.outputPath(`${monster.id}.png`);
        await page.screenshot({ path });
        await info.attach(monster.id, { path, contentType: "image/png" });

        const sameMonster = ({ monsters }: Awaited<ReturnType<typeof readHuntProbe>>) => {
          const observed = monsters.find(({ id }) => id === visibleMonster.id);
          if (!observed) throw new Error(`探針無法追蹤${monster.name} #${visibleMonster.id}`);
          return observed;
        };

        if (!approach) {
          expect(visibleMonster).toMatchObject({
            facing: "south",
            animation: { key: "idle", frame: 0 },
          });
          await page.clock.runFor(380);
          const breathing = sameMonster(await readHuntProbe(page));
          expect(breathing).toMatchObject({
            facing: "south",
            animation: { key: "idle", frame: 1 },
          });
          expect(breathing.world).toEqual(visibleMonster.world);
          await expectLiveMonster(page, breathing);
          if (withStick) {
            await withStick(async (steer) => {
              // Provoke the west beetle from directly beside it so its charge
              // stays clear of the player's damage number at contact.
              const westOffset = 32;
              const { world: player } = (await readHuntProbe(page)).player;
              const travelMs = (distance: number) =>
                Math.round((distance / ground.playerMovementSpeed) * 1000);
              await steer({ x: -1, y: 0, ms: travelMs(player.x - breathing.world.x + 48) });
              await steer({ x: 0, y: -1, ms: travelMs(player.y - breathing.world.y) });
              const { world: flank } = (await readHuntProbe(page)).player;
              await steer({ x: 1, y: 0, ms: travelMs(breathing.world.x - westOffset - flank.x) });
              for (let tick = 0; tick < 30; tick += 1) {
                const frame = await readHuntProbe(page);
                const beetle = sameMonster(frame);
                const dx = beetle.world.x - frame.player.world.x;
                const dy = beetle.world.y - frame.player.world.y;
                const adjustX = direction(dx - westOffset);
                const adjustY = direction(dy);
                if (!adjustX && !adjustY) break;
                await steer({ x: adjustX, y: adjustY, ms: 65 });
              }
            });
            const frame = await readHuntProbe(page);
            const distanceTo = ({ world }: (typeof frame.monsters)[number]) =>
              Math.hypot(world.x - frame.player.world.x, world.y - frame.player.world.y);
            const distanceToTarget = distanceTo(sameMonster(frame));
            const otherDistances = frame.monsters
              .filter(({ id, animation }) => id !== visibleMonster.id && animation.key !== "death")
              .map(distanceTo);
            expect(distanceToTarget, "礦甲蟲在普攻範圍內").toBeLessThan(basicAttack.range);
            expect(distanceToTarget + 6, "普攻目標比其他怪物至少近 6 px").toBeLessThan(
              Math.min(...otherDistances),
            );
            await page.getByRole("button", { name: "普攻", exact: true }).tap();
          } else {
            await clickCanvas(page, breathing.canvas);
          }
        } else if (monster.id === thornBee.id) {
          expect(visibleMonster.windup).toBeNull();
          if (withStick) {
            await withStick(async (steer) => {
              for (let step = 0; step < 40; step += 1) {
                const frame = await readHuntProbe(page);
                const bee = sameMonster(frame);
                const dx = bee.world.x - frame.player.world.x;
                const dy = bee.world.y - frame.player.world.y;
                if (Math.hypot(dx, dy) <= 42) return;
                await steer({ x: direction(dx), y: direction(dy), ms: 65 });
              }
              throw new Error("無法走到刺蜂的普攻範圍");
            });
            await page.getByRole("button", { name: "普攻", exact: true }).tap();
          } else {
            await clickCanvas(page, initialPose.canvas);
          }
        }
        let current = visibleMonster;
        for (let tick = 0; tick < 75 && !current.windup; tick += 1) {
          await page.clock.runFor(25);
          current = sameMonster(await readHuntProbe(page));
        }
        expect(current).toMatchObject({
          animation: { key: "attack", frame: 0 },
          windup: { kind: approach ?? "charge" },
        });

        if (monster.id === caveBat.id) expect(current.facing).toBe("south");
        const facing = current.facing;
        const windup = await readHuntProbe(page);
        if (monster.id === caveBat.id && withStick) {
          // Step off the bat's centerline during windup so the player and damage number
          // leave the attack cel visible while the player stays within melee range.
          await withStick((steer) => steer({ x: -1, y: -1, ms: 220 }));
        }
        if (monster.id === thornBee.id && current.windup?.kind === "dash") {
          const { x, y } = current.windup.facing;
          const from = windup.player.world;
          const dx = from.x - current.world.x;
          const dy = from.y - current.world.y;
          const retreat = Math.max(0, 64 - Math.hypot(dx, dy));
          if (withStick) {
            await withStick((steer) =>
              steer({
                x: direction(x * 10),
                y: direction(y * 10),
                ms: Math.round((retreat / ground.playerMovementSpeed) * 1000),
              }),
            );
          } else {
            // Move to the north side of this dash so the bee draws in front of the
            // player on contact. The lateral step stays inside the dash hit radius.
            const sidestep = 20;
            await clickWorldPoint(page, ground, from, {
              x: from.x + x * retreat - y * sidestep,
              y: from.y + y * retreat + x * sidestep,
            });
          }
        }
        if (!approach) {
          const dx = windup.player.world.x - current.world.x;
          const dy = windup.player.world.y - current.world.y;
          const distance = Math.hypot(dx, dy);
          if (withStick) {
            await withStick((steer) => steer({ x: direction(dx), y: direction(dy), ms: 330 }));
          } else {
            // Meet the charge with the side of the player's collision box so
            // the player and the damage number leave more of the attack cel visible.
            const from = windup.player.world;
            const x = dx / distance;
            const y = dy / distance;
            const sidestep = 20;
            await clickWorldPoint(page, ground, from, {
              x: from.x + x * 74 + y * sidestep,
              y: from.y + y * 74 - x * sidestep,
            });
          }
        }

        let frame = await readHuntProbe(page);
        let before = current;
        let windupEndedAt = windup.timeMs;
        for (let tick = 0; tick < 88 && frame.healthRatio === windup.healthRatio; tick += 1) {
          before = current;
          await page.clock.runFor(16);
          frame = await readHuntProbe(page);
          current = sameMonster(frame);
          if (before.windup && !current.windup) windupEndedAt = frame.timeMs;
        }
        expect(frame.healthRatio, JSON.stringify({ current, player: frame.player })).toBeLessThan(
          windup.healthRatio,
        );
        expect(frame.damageNumbers).toContainEqual({
          target: "player",
          value: damage,
          appearedAtMs: frame.timeMs,
        });
        expect(current).toMatchObject({
          facing,
          animation: { key: "attack", frame: 1 },
          windup: null,
        });
        const contact = await page.screenshot({ scale: "css" });
        await info.attach("contact", {
          body: contact,
          contentType: "image/png",
        });
        if (approach !== "melee") {
          expect(before).toMatchObject({ windup: null, animation: { key: "attack", frame: 0 } });
          if (monster.id === mineBeetle.id) {
            if (withStick) await expectLiveMonster(page, current, contact);
            const travelMs = frame.timeMs - windupEndedAt;
            expect(travelMs).toBeGreaterThan(80);
            expect(travelMs).toBeLessThan(mineBeetle.attackPattern.durationMs - 16);
            await info.attach("charge-travel-ms", {
              body: String(travelMs),
              contentType: "text/plain",
            });
          }
        }
        // The damage number can cover the attack cel on contact. Sample the same cel
        // once the number has risen, while separately asserting the contact timestamp.
        await page.clock.runFor(64);
        current = sameMonster(await readHuntProbe(page));
        expect(current.animation).toEqual({ key: "attack", frame: 1 });
        await expectLiveMonster(page, current);
      });
    }
  });
}
