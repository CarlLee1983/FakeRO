import { type CDPSession, expect, type Locator, type Page } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { abandonedMine } from "../../src/domain/mine";
import { type CharacterSaveV4, saveCharacter } from "../../src/domain/save-format";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { type Leg, pauseHuntClock, stickMove } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave } from "./saved-character";

const novice = createCharacter();
const unarmed = { ...novice.equipped, weapon: null };
// A legal v4 save with three unspent skill points. Fighting unarmed gives the beetle
// time to retaliate while this novice's LUK makes both criticals and Lucky possible.
const miningNovice = saveCharacter({
  ...novice,
  baseLevel: 6,
  jobLevel: 4,
  equipped: unarmed,
  stats: { ...novice.stats, vit: 6, luk: 19 },
});

async function openSavedGame(page: Page, save: CharacterSaveV4, seed: number) {
  await pauseHuntClock(page);
  await installCharacterSave(page, save);
  await page.goto(`./?e2e&seed=${seed}`);
  await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
}

async function nearerBeetle(page: Page) {
  const { player, monsters } = await readHuntProbe(page);
  const distance = ({ world }: (typeof monsters)[number]) =>
    Math.hypot(world.x - player.world.x, world.y - player.world.y);
  const [beetle] = monsters
    .filter(({ kind, onScreen }) => kind === "mine-beetle" && onScreen)
    .sort((left, right) => distance(left) - distance(right));
  if (!beetle) throw new Error("找不到礦坑入口外的礦甲蟲");
  return beetle;
}

async function moveStick(page: Page, touch: CDPSession, leg: Leg) {
  const stick = page.getByRole("button", { name: "移動搖桿" });
  const box = await stick.boundingBox();
  if (!box) throw new Error("找不到觸控搖桿");
  const thumb = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
  const move = stickMove(page, touch, thumb, box.width / 3);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
  try {
    await move(leg);
  } finally {
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
}

async function fightUntilFeedback(page: Page, target: number) {
  const seen = { miss: false, critical: false, lucky: false };
  // The feedback remains visible for 900 ms, longer than each sampling step.
  for (let sample = 0; sample < 45; sample += 1) {
    await page.clock.runFor(650);
    for (const result of (await readHuntProbe(page)).damageNumbers) {
      if (result.target === target && result.value === "Miss") seen.miss = true;
      if (result.target === target && result.critical && typeof result.value === "number") {
        seen.critical = true;
      }
      if (result.target === "player" && result.value === "Lucky") seen.lucky = true;
    }
    if (Object.values(seen).every(Boolean)) break;
  }
  expect(seen).toEqual({ miss: true, critical: true, lucky: true });
}

async function approachMine(page: Page) {
  await clickWorldPoint(page, abandonedMine, abandonedMine.arrival, { x: 800, y: 945 });
  await page.clock.runFor(850);
}

const layouts = [
  { label: "桌機 960 × 540", viewport: { width: 960, height: 540 }, touch: false },
  { label: "手機橫向 844 × 390", viewport: { width: 844, height: 390 }, touch: true },
];

for (const { label, viewport, touch } of layouts) {
  test.describe(`里程碑 6 ${label}`, () => {
    test.use({ locale: "zh-TW", viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });

    test("預覽與確認加點、看見普攻擲骰、學到基本技能 3 並坐下", async ({ page, context }) => {
      // Keep the fight's fixed clock budget when browser rendering is slower on CI.
      test.setTimeout(60_000);
      // The joystick approach and desktop click use different rolls before contact.
      await openSavedGame(page, miningNovice, touch ? 384 : 155170);
      const touchSession = touch ? await context.newCDPSession(page) : undefined;
      const activate = (button: Locator) => (touch ? button.tap() : button.click());
      const character = page.getByRole("dialog", { name: "角色素質" });
      const skills = page.getByRole("dialog", { name: "技能", exact: true });
      const toggleCharacter = () =>
        touch
          ? activate(page.getByRole("button", { name: "角色", exact: true }))
          : page.keyboard.press("Alt+KeyA");
      const toggleSkills = () =>
        touch
          ? activate(page.getByRole("button", { name: "技能", exact: true }))
          : page.keyboard.press("Alt+KeyS");
      const sit = page.getByRole("button", { name: "坐下", exact: true });

      await toggleCharacter();
      await expect(character.getByText("剩餘素質點 10", { exact: true })).toBeVisible();
      await activate(character.getByRole("button", { name: "增加 DEX" }));
      await expect(character.getByText("7 → 8", { exact: true })).toBeVisible();
      await expect(character.getByText("剩餘素質點 10", { exact: true })).toBeVisible();
      await activate(character.getByRole("button", { name: "確認加點" }));
      await expect(character.getByText("剩餘素質點 8", { exact: true })).toBeVisible();
      await expect(
        character.getByRole("row", { name: /^DEX / }).getByText("2 + 0", { exact: true }),
      ).toBeVisible();
      await toggleCharacter();
      await expect(character).toBeHidden();

      await activate(page.getByRole("button", { name: "出發前往廢棄礦坑" }));
      await page.clock.runFor(100);
      if (touchSession) {
        await moveStick(page, touchSession, { x: 0, y: -1, ms: 750 });
      } else {
        await approachMine(page);
      }
      const beetle = await nearerBeetle(page);
      if (touchSession) {
        // Move in short steps so the actual touch attack reaches this beetle.
        for (let step = 0; step < 12; step += 1) {
          const frame = await readHuntProbe(page);
          const current = frame.monsters.find(({ id }) => id === beetle.id);
          if (!current) throw new Error("找不到要交戰的礦甲蟲");
          const dx = current.world.x - frame.player.world.x;
          const dy = current.world.y - frame.player.world.y;
          if (Math.hypot(dx, dy) <= 43) break;
          const direction = (offset: number) => (Math.abs(offset) < 16 ? 0 : offset < 0 ? -1 : 1);
          await moveStick(page, touchSession, { x: direction(dx), y: direction(dy), ms: 100 });
        }
      }
      const before = await readHuntProbe(page);
      if (!touchSession) await clickCanvas(page, beetle.canvas);
      await toggleCharacter();
      await expect(character).toBeVisible();
      if (touchSession) {
        const attack = await page.getByRole("button", { name: "普攻" }).boundingBox();
        if (!attack) throw new Error("找不到觸控普攻按鈕");
        await touchSession.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x: attack.x + attack.width / 2, y: attack.y + attack.height / 2 }],
        });
      }
      try {
        await fightUntilFeedback(page, beetle.id);
      } finally {
        await touchSession?.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
      const after = await readHuntProbe(page);
      expect(after.timeMs).toBeGreaterThan(before.timeMs);
      expect(after.healthRatio).toBeLessThan(before.healthRatio);
      await expect(character).toBeVisible();
      await toggleCharacter();
      await expect(character).toBeHidden();

      if (touchSession) {
        await moveStick(page, touchSession, { x: 0, y: 1, ms: 1250 });
      } else {
        // Aim just inside the entrance, above the bottom shortcut bar.
        await clickCanvas(page, {
          x: after.entrance.x,
          y: after.entrance.y - after.entrance.h / 2 + 32,
        });
        await page.clock.runFor(1400);
      }
      await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();

      await toggleSkills();
      const learn = skills.getByRole("button", { name: "學習基本技能" });
      await expect(skills).toContainText("剩餘技能點 3");
      await activate(learn);
      await activate(learn);
      await expect(skills).toContainText("基本技能 2 / 9");
      if (touchSession) {
        await expect(sit).toBeDisabled();
      } else {
        await page.keyboard.press("Insert");
        await page.clock.runFor(50);
        expect((await readHuntProbe(page)).player.animation.key).toBe("idle");
      }
      await activate(learn);
      await expect(skills).toContainText("基本技能 3 / 9");
      await expect(skills).toContainText("剩餘技能點 0");
      await expect(learn).toBeDisabled();

      const beforeSit = await readHuntProbe(page);
      if (touchSession) {
        await expect(sit).toBeEnabled();
        await activate(sit);
      } else {
        await page.keyboard.press("Insert");
      }
      await page.clock.runFor(50);
      const seated = await readHuntProbe(page);
      expect(seated.player.animation.key).toBe("sit");
      expect(seated.timeMs).toBeGreaterThan(beforeSit.timeMs);
      await expect(skills).toBeVisible();
    });
  });
}

test.describe("死亡與復活", () => {
  test.describe.configure({ timeout: 60_000 });
  test.use({
    locale: "zh-TW",
    viewport: { width: 960, height: 540 },
    isMobile: false,
    hasTouch: false,
  });

  test("倒下後等待玩家按回到存點，以半血復活並保留兩種經驗", async ({ page }) => {
    await openSavedGame(
      page,
      saveCharacter({ ...novice, equipped: unarmed, baseExperience: 12, jobExperience: 8 }),
      42,
    );
    const town = page.getByRole("heading", { name: "風車鎮", exact: true });
    const depart = page.getByRole("button", { name: "出發前往廢棄礦坑" });
    const baseExp = page.getByRole("progressbar", { name: "Base 經驗" });
    const jobExp = page.getByRole("progressbar", { name: "Job 經驗" });
    await expect(baseExp).toHaveAttribute("value", "12");
    await expect(jobExp).toHaveAttribute("value", "8");
    await depart.click();
    await page.clock.runFor(100);
    await approachMine(page);
    const beetle = await nearerBeetle(page);
    await clickCanvas(page, beetle.canvas);

    const revive = page.getByRole("button", { name: "回到存點" });
    for (let tick = 0; tick < 18 && !(await revive.isVisible()); tick += 1) {
      await page.clock.runFor(1000);
    }
    await expect(revive).toBeVisible();
    await expect(page.getByText("損失 Base 0、Job 0 經驗")).toBeVisible();
    await expect(town).toHaveCount(0);
    await page.clock.runFor(3000);
    await expect(revive).toBeVisible();
    await expect(town).toHaveCount(0);

    await revive.click();
    await expect(town).toBeVisible();
    await expect(page.getByText("25 / 50", { exact: true })).toBeVisible();
    await expect(baseExp).toHaveAttribute("value", "12");
    await expect(jobExp).toHaveAttribute("value", "8");
    await depart.click();
    await page.clock.runFor(100);
    expect((await readHuntProbe(page)).healthRatio).toBe(0.5);
  });

  test("鐵衛死亡扣除的經驗在重整後仍可核對，按回到存點才復活", async ({ page }) => {
    await openSavedGame(
      page,
      saveCharacter({
        ...novice,
        job: "iron-guard",
        skills: { ...novice.skills, basic: 9 },
        quests: { ...novice.quests, ironGuardTrial: { status: "completed" } },
        equipped: unarmed,
        baseExperience: 12,
        jobExperience: 8,
      }),
      42,
    );
    const town = page.getByRole("heading", { name: "風車鎮", exact: true });
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    await approachMine(page);
    await clickCanvas(page, (await nearerBeetle(page)).canvas);

    const death = page.getByRole("dialog", { name: "角色已倒下" });
    const revive = death.getByRole("button", { name: "回到存點" });
    for (let tick = 0; tick < 25 && !(await revive.isVisible()); tick += 1) {
      await page.clock.runFor(1000);
    }
    await expect(death).toContainText("損失 Base 9、Job 6 經驗");

    await page.reload();
    await expect(death).toContainText("損失 Base 9、Job 6 經驗");
    await expect(town).toHaveCount(0);
    await revive.click();
    await expect(town).toBeVisible();
    await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
    const baseExp = page.getByRole("progressbar", { name: "Base 經驗" });
    const jobExp = page.getByRole("progressbar", { name: "Job 經驗" });
    await expect(baseExp).toHaveAttribute("value", "3");
    await expect(jobExp).toHaveAttribute("value", "2");
    await page.reload();
    await expect(town).toBeVisible();
    await expect(baseExp).toHaveAttribute("value", "3");
    await expect(jobExp).toHaveAttribute("value", "2");
  });

  test("Base 與 Job 皆滿級的鐵衛在實戰倒下時顯示兩條零損失", async ({ page }) => {
    await pauseHuntClock(page);
    await installCharacterSave(
      page,
      saveCharacter(
        {
          ...novice,
          job: "iron-guard",
          skills: { ...novice.skills, basic: 9 },
          quests: { ...novice.quests, ironGuardTrial: { status: "completed" } },
          equipped: unarmed,
          baseLevel: 50,
          jobLevel: 50,
        },
        { experienceLoss: { base: 0, job: 0 }, remainingSp: 0 },
      ),
    );
    await page.goto("./?e2e&seed=42");
    const death = page.getByRole("dialog", { name: "角色已倒下" });
    const revive = death.getByRole("button", { name: "回到存點" });
    await revive.click();
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    await approachMine(page);
    await clickCanvas(page, (await nearerBeetle(page)).canvas);
    for (let tick = 0; tick < 25 && !(await revive.isVisible()); tick += 1) {
      await page.clock.runFor(250);
    }
    await expect(death).toContainText("損失 Base 0、Job 0 經驗");
    await revive.click();
    await expect(page.getByText("Base 等級 50")).toBeVisible();
    await expect(page.getByText("Job 等級 50")).toBeVisible();
    await expect(page.getByText("MAX", { exact: true })).toHaveCount(2);
  });
});
