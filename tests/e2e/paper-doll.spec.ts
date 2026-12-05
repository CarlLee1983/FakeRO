import { expect, type Page, test } from "@playwright/test";
import { changeEquipment, createCharacter } from "../../src/domain/character";
import { meadow } from "../../src/domain/meadow";
import { saveCharacter } from "../../src/domain/save-format";
import { clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

test.use({ locale: "zh-TW", viewport: { width: 960, height: 540 } });

async function enterMeadow(page: Page, query = "e2e") {
  await pauseHuntClock(page);
  await page.goto(`./?${query}`);
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
}

function weaponLayer(layers: { part: string; flipX: boolean }[]) {
  return layers.find((layer) => layer.part === "weapon");
}

test("穿上短劍進獵場時，探針的武器外觀是短劍且武器層顯示", async ({ page }) => {
  await enterMeadow(page);
  const { player } = await readHuntProbe(page);
  expect(player.appearances).toEqual({ weapon: "dagger", head: null, shield: null });
  expect(weaponLayer(player.layers)?.part).toBe("weapon");
});

test("卸下武器後進獵場沒有武器層", async ({ page }) => {
  const save = saveCharacter(changeEquipment(createCharacter(), 1, "unequip"));
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(save));
  await enterMeadow(page);
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBeNull();
  expect(weaponLayer(player.layers)).toBeUndefined();
});

test("坐下時武器層隱藏，起身後恢復", async ({ page }) => {
  await page.addInitScript(
    (save) => {
      localStorage.setItem("fakero:save", JSON.stringify(save));
    },
    saveCharacter({
      ...createCharacter(),
      jobLevel: 4,
      skills: { ...createCharacter().skills, basic: 3 },
    }),
  );
  await enterMeadow(page);
  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  const seated = await readHuntProbe(page);
  expect(seated.player.animation).toEqual({ key: "sit", frame: 0 });
  expect(seated.player.appearances.weapon).toBe("dagger");
  expect(weaponLayer(seated.player.layers)).toBeUndefined();

  await page.keyboard.press("Insert");
  await page.clock.runFor(50);
  const standing = await readHuntProbe(page);
  expect(standing.player.animation.key).toBe("idle");
  expect(weaponLayer(standing.player.layers)?.part).toBe("weapon");
});

test("往西時身體與武器層都翻轉", async ({ page }) => {
  await enterMeadow(page);
  const start = await readHuntProbe(page);
  await clickWorldPoint(page, meadow, start.player.world, {
    x: start.player.world.x - 80,
    y: start.player.world.y,
  });
  await page.clock.runFor(800);
  const moving = await readHuntProbe(page);
  expect(moving.player.facing).toBe("west");
  expect(moving.player.layers.map((layer) => layer.part)).toEqual(["body", "weapon"]);
  expect(moving.player.layers.every((layer) => layer.flipX)).toBe(true);
});

test("重新整理後，已穿的短劍仍在", async ({ page }) => {
  const save = saveCharacter(createCharacter());
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(save));
  await enterMeadow(page);
  expect((await readHuntProbe(page)).player.appearances.weapon).toBe("dagger");

  await page.reload();
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBe("dagger");
  expect(weaponLayer(player.layers)?.part).toBe("weapon");
});

test("重新整理後，卸下的武器不會回到預設的短劍", async ({ page }) => {
  const save = saveCharacter(changeEquipment(createCharacter(), 1, "unequip"));
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(save));
  await enterMeadow(page);
  expect((await readHuntProbe(page)).player.appearances.weapon).toBeNull();

  await page.reload();
  await page.clock.runFor(100);
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBeNull();
  expect(weaponLayer(player.layers)).toBeUndefined();
});

test("?swap=none 在實機卸下已穿的單手劍", async ({ page }) => {
  await enterMeadow(page, "e2e&swap=none");
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBeNull();
  expect(weaponLayer(player.layers)).toBeUndefined();
});

test("?swap=one-hand-sword 給空手角色換上單手劍", async ({ page }) => {
  const bare = saveCharacter(changeEquipment(createCharacter(), 1, "unequip"));
  await page.addInitScript((stored) => {
    localStorage.setItem("fakero:save", stored);
  }, JSON.stringify(bare));
  await enterMeadow(page, "e2e&swap=one-hand-sword");
  const { player } = await readHuntProbe(page);
  expect(player.appearances.weapon).toBe("one-hand-sword");
  expect(weaponLayer(player.layers)?.part).toBe("weapon");
});
