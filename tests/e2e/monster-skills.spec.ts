import { expect } from "@playwright/test";
import { createCharacter, withCharacterStats } from "../../src/domain/character";
import { crossesInterior } from "../../src/domain/hunting-ground";
import { saveCharacter } from "../../src/domain/save-format";
import { sunkenTemple, templeGatekeeper } from "../../src/domain/temple";
import { test } from "./gameplay-test";
import { pointOnCanvas, worldToLogicalCanvas } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave } from "./saved-character";
import { walkTempleFrom } from "./temple-playthrough";

test.use({ viewport: { width: 960, height: 540 }, locale: "zh-TW" });

test("看到守門者直射前搖後走出射線，出手時角色不扣血", async ({ page }) => {
  await pauseHuntClock(page);
  const novice = createCharacter();
  const save = saveCharacter(
    withCharacterStats({
      ...novice,
      baseLevel: 25,
      stats: { ...novice.stats, vit: 26 },
    }),
  );
  await installCharacterSave(page, save);
  await page.goto("./?e2e&seed=7");
  await page.clock.runFor(500);
  await page.getByRole("button", { name: "出發前往沉沒神殿" }).click();
  await page.clock.runFor(100);

  const walk = walkTempleFrom(page);
  for (const y of [1080, 900, 710, 525, 445]) await walk({ x: 650, y });
  await walk({ x: 800, y: 425 });
  await walk({ x: 800, y: 335 });

  const read = async () => {
    const frame = await readHuntProbe(page);
    const boss = frame.monsters.find(({ kind }) => kind === templeGatekeeper.id);
    if (!boss) throw new Error("神殿缺少守門者");
    return { frame, boss };
  };
  let current = await read();
  // Observe the start of a fresh windup to give the player the full dodge window.
  let sawIdle = current.boss.windup === null;
  for (let i = 0; i < 200; i += 1) {
    await page.clock.runFor(32);
    current = await read();
    sawIdle ||= current.boss.windup === null;
    if (sawIdle && current.boss.windup?.kind === "beam") break;
  }
  const { frame, boss } = current;
  const beam = boss.windup;
  expect(beam?.kind).toBe("beam");
  if (beam?.kind !== "beam") throw new Error("守門者未直射");

  const { world: origin } = boss;
  const { world: player } = frame.player;
  const axisDistance = (point: typeof player) =>
    Math.abs((point.x - origin.x) * beam.facing.y - (point.y - origin.y) * beam.facing.x);
  expect(axisDistance(player)).toBeLessThan(14);
  const dodge = [56, -56]
    .map((side) => ({
      x: player.x - side * beam.facing.y,
      y: player.y + side * beam.facing.x,
    }))
    .find(
      (point) =>
        point.y <= 380 &&
        sunkenTemple.obstacles.every((obstacle) => !crossesInterior(player, point, obstacle)),
    );
  if (!dodge) throw new Error("守門者直射旁沒有閃避空間");
  // Drag to issue a ground move even when a monster overlaps the dodge point.
  const from = await pointOnCanvas(page, frame.player.canvas);
  const to = await pointOnCanvas(page, worldToLogicalCanvas(sunkenTemple.world, player, dodge));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  try {
    await page.mouse.move(to.x, to.y);
  } finally {
    await page.mouse.up();
  }
  let beforeRelease = current.frame;
  for (let i = 0; i < 70 && current.boss.windup; i += 1) {
    beforeRelease = current.frame;
    await page.clock.runFor(16);
    current = await read();
  }
  expect(current.boss.windup).toBeNull();
  expect(current.boss.animation.key).toBe("attack");
  expect(axisDistance(current.frame.player.world)).toBeGreaterThan(14);
  expect(axisDistance(beforeRelease.player.world)).toBeGreaterThan(14);
  expect(current.frame.healthRatio).toBe(beforeRelease.healthRatio);
});
