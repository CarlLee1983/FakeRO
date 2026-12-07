import { expect, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import {
  grassRatCard,
  leatherCap,
  ratTail,
  straightSword,
  woodenShield,
} from "../../src/domain/items";
import { meadow } from "../../src/domain/meadow";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { test } from "./gameplay-test";
import { hudRegion } from "./hud-sampler";
import { clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave, starterSave } from "./saved-character";
import { templeTouchControls } from "./temple-playthrough";

const character = {
  ...starterSave,
  baseLevel: 5,
  jobLevel: 4,
  money: 120,
  skills: { ...starterSave.skills, basic: 3 },
  inventory: {
    ...starterSave.inventory,
    materials: { [ratTail.id]: 4 },
    cards: { [grassRatCard.id]: 1 },
    equipment: [
      ...starterSave.inventory.equipment,
      { id: 3, kindId: leatherCap.id, refine: 0, sockets: [] },
      { id: 4, kindId: woodenShield.id, refine: 0, sockets: [] },
      { id: 5, kindId: straightSword.id, refine: 0, sockets: [] },
    ],
  },
  nextEquipmentId: 6,
} satisfies CharacterSaveV4;

const cap = "+0 皮帽 #3";
const shield = "+0 木盾 #4";
const sword = "+0 直劍 #5";

async function sampleActor(page: Page) {
  const { player } = await readHuntProbe(page);
  // The 2× idle cel is 112 pixels wide. The cap extends above the cel's top edge.
  const clip = await hudRegion(page, player.canvas.x - 56, player.canvas.y - 120, 112, 125);
  const screenshot = await page.screenshot({ scale: "css", clip });
  return { player, pixels: await sharp(screenshot).removeAlpha().raw().toBuffer() };
}

function changedPixels(before: Buffer, after: Buffer) {
  expect(after.length).toBe(before.length);
  let changed = 0;
  for (let offset = 0; offset < before.length; offset += 3) {
    if (
      before[offset] !== after[offset] ||
      before[offset + 1] !== after[offset + 1] ||
      before[offset + 2] !== after[offset + 2]
    ) {
      changed += 1;
    }
  }
  return changed;
}

async function expectCompleteLoadout(loadout: Locator) {
  const slots = loadout.getByRole("button");
  await expect(slots).toHaveCount(8);
  for (const slot of await slots.all()) await expect(slot).toBeInViewport({ ratio: 1 });
  await expect(loadout.getByRole("img", { name: "角色外觀" })).toBeInViewport({ ratio: 1 });
}

test("狹窄桌機視窗的背包不重疊，滿背包時可立即用鍵盤穿戴第一件備用裝備", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 540 });
  await pauseHuntClock(page);
  const spares = Array.from({ length: 24 }, (_, index) => ({
    id: index + character.nextEquipmentId,
    kindId: woodenShield.id,
    refine: 0 as const,
    sockets: [],
  }));
  await installCharacterSave(page, {
    ...character,
    inventory: {
      ...character.inventory,
      equipment: [...character.inventory.equipment, ...spares],
    },
    nextEquipmentId: character.nextEquipmentId + spares.length,
  });
  await page.goto("./?e2e&seed=168");

  const openBag = page.getByRole("button", { name: "背包", exact: true });
  const bag = page.getByRole("dialog", { name: "背包", exact: true });
  const loadout = bag.getByRole("group", { name: "目前穿戴" });
  const grid = bag.getByRole("list", { name: "裝備" });
  const capTile = grid.getByRole("button", { name: cap, exact: true });
  const capEquip = bag.getByRole("button", { name: `穿戴 ${cap}`, exact: true });

  async function checkLayout() {
    await expect(loadout).toBeVisible();
    await expect(grid).toBeVisible();
    const outer = await bag.boundingBox();
    const slots = await loadout.boundingBox();
    const items = await grid.boundingBox();
    if (!outer || !slots || !items) throw new Error("找不到背包版面");
    expect(slots.x).toBeGreaterThanOrEqual(outer.x);
    expect(slots.x + slots.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(items.x).toBeGreaterThanOrEqual(outer.x);
    expect(items.x + items.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(items.y).toBeGreaterThanOrEqual(slots.y + slots.height);
  }

  await openBag.click();
  await checkLayout();
  await expect(grid.getByRole("listitem")).toHaveCount(29);
  await expect(grid.getByRole("button", { name: "+0 木盾 #29", exact: true })).not.toBeInViewport();
  for (let step = 0; step < 16; step += 1) {
    if (await capTile.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(capTile).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(capEquip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(loadout.getByRole("button", { name: `頭 · ${cap}`, exact: true })).toBeVisible();

  await bag.getByRole("button", { name: "關閉背包視窗" }).click();
  await page.getByRole("button", { name: "出發前往風車草原" }).click();
  await page.clock.runFor(100);
  for (const name of ["返回城鎮", "暫停", "角色", "技能", "背包", "任務日誌"]) {
    await page.getByRole("button", { name, exact: true }).click({ trial: true });
  }
  await openBag.click();
  await checkLayout();
});

for (const { device, viewport, touch } of [
  { device: "桌機", viewport: { width: 960, height: 540 }, touch: false },
  { device: "手機橫向", viewport: { width: 844, height: 390 }, touch: true },
]) {
  test.describe(device, () => {
    test.use({ viewport, isMobile: touch, hasTouch: touch, locale: "zh-TW", deviceScaleFactor: 1 });

    test("圖像背包和紙娃娃反映穿戴、獵場換裝、坐下與重整", async ({ page, context }, info) => {
      await pauseHuntClock(page);
      await installCharacterSave(page, character);
      await page.goto("./?e2e&seed=168");
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const activate = (control: Locator) => (touch ? control.tap() : control.click());
      const openBag = async () => {
        await activate(button("背包"));
        // Preview loading starts in an effect after the bag paints.
        await page.clock.runFor(100);
      };
      const bag = page.getByRole("dialog", { name: "背包", exact: true });
      const closeBag = bag.getByRole("button", { name: "關閉背包視窗", exact: true });
      const grid = bag.getByRole("list", { name: "裝備", exact: true });
      const loadout = bag.getByRole("group", { name: "目前穿戴", exact: true });
      const slot = (name: string) => loadout.getByRole("button", { name, exact: true });
      const doll = bag.getByRole("img", { name: "角色外觀", exact: true });
      const dollPart = (part: string) => doll.locator(`[data-paper-doll-part="${part}"]`);
      const gear = (name: string) => grid.getByRole("button", { name, exact: true });
      const selectGear = (name: string) => activate(gear(name));
      const act = (name: string) => activate(bag.getByRole("button", { name, exact: true }));
      const capture = async (name: string) => {
        const path = info.outputPath(`${name}.png`);
        await page.screenshot({ path, scale: "css" });
        await info.attach(name, { path, contentType: "image/png" });
      };

      await openBag();
      if (touch) await expectCompleteLoadout(loadout);
      else await expect(loadout.getByRole("button")).toHaveCount(8);
      await expect(dollPart("weapon")).toHaveAttribute("data-paper-doll-appearance", "dagger");
      const capIcon = gear(cap).locator(".inventory-icon");
      const shieldIcon = gear(shield).locator(".inventory-icon");
      await expect(capIcon).toBeVisible();
      await expect(shieldIcon).toBeVisible();
      await expect(capIcon).toHaveCSS("background-image", /url\(.+\.png/);
      await expect(shieldIcon).toHaveCSS("background-image", /url\(.+\.png/);
      expect(
        await capIcon.evaluate((element) => getComputedStyle(element).backgroundPosition),
      ).not.toBe(
        await shieldIcon.evaluate((element) => getComputedStyle(element).backgroundPosition),
      );

      await selectGear(cap);
      await activate(slot("鞋 · 未穿戴"));
      await expect(slot("鞋 · 未穿戴")).toBeVisible();
      await expect(slot("頭 · 未穿戴")).toBeVisible();
      await expect(dollPart("head")).toHaveCount(0);
      await selectGear(cap);
      await activate(slot("頭 · 未穿戴"));
      await expect(slot(`頭 · ${cap}`)).toBeVisible();
      await selectGear(shield);
      await act(`穿戴 ${shield}`);
      await selectGear(sword);
      await activate(slot("武器 · +0 舊刀 #1"));
      await page.clock.runFor(100);
      await expect(slot(`武器 · ${sword}`)).toBeVisible();
      await expect(gear("+0 舊刀 #1")).toBeVisible();
      await expect(dollPart("head")).toHaveAttribute("data-paper-doll-appearance", "leather-cap");
      await expect(dollPart("shield")).toHaveAttribute(
        "data-paper-doll-appearance",
        "wooden-shield",
      );
      await expect(dollPart("weapon")).toHaveAttribute(
        "data-paper-doll-appearance",
        "one-hand-sword",
      );
      await expect(slot(`頭 · ${cap}`)).toBeVisible();
      await expect(slot(`盾 · ${shield}`)).toBeVisible();
      await expect(doll.locator("img")).toHaveCount(4);
      await expect
        .poll(() =>
          doll
            .locator("img")
            .evaluateAll((images) =>
              images.every(
                (image) =>
                  image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
              ),
            ),
        )
        .toBe(true);
      const townLayers = await doll.locator("[data-paper-doll-part]").evaluateAll((images) =>
        images.map(({ dataset }) => ({
          part: dataset.paperDollPart,
          frame: dataset.paperDollFrame,
        })),
      );
      await bag.getByRole("heading", { name: "背包", exact: true }).scrollIntoViewIfNeeded();
      await capture("town-inventory");
      await activate(closeBag);
      await activate(button("出發前往風車草原"));
      await page.clock.runFor(100);
      const armed = await sampleActor(page);
      expect(armed.player.appearances).toEqual({
        weapon: "one-hand-sword",
        head: "leather-cap",
        shield: "wooden-shield",
      });
      expect(armed.player.layers.map(({ part, frame }) => ({ part, frame }))).toEqual(townLayers);
      await capture("hunt-equipped");

      await openBag();
      if (touch) await expectCompleteLoadout(loadout);
      await activate(slot(`頭 · ${cap}`));
      await act(`卸下 ${cap}`);
      await activate(closeBag);
      await page.clock.runFor(34);
      const bareHead = await sampleActor(page);
      expect(bareHead.player.world).toEqual(armed.player.world);
      expect(bareHead.player.animation).toEqual(armed.player.animation);
      expect(bareHead.player.appearances).toEqual({ ...armed.player.appearances, head: null });
      expect(changedPixels(armed.pixels, bareHead.pixels)).toBeGreaterThan(15);

      await openBag();
      await activate(slot(`盾 · ${shield}`));
      await act(`卸下 ${shield}`);
      await activate(closeBag);
      await page.clock.runFor(34);
      const bareShield = await sampleActor(page);
      expect(bareShield.player.world).toEqual(armed.player.world);
      expect(bareShield.player.animation).toEqual(armed.player.animation);
      expect(bareShield.player.appearances).toEqual({
        weapon: "one-hand-sword",
        head: null,
        shield: null,
      });
      expect(changedPixels(bareHead.pixels, bareShield.pixels)).toBeGreaterThan(15);

      await openBag();
      await selectGear(cap);
      await act(`穿戴 ${cap}`);
      await selectGear(shield);
      await act(`穿戴 ${shield}`);
      await activate(closeBag);
      await page.clock.runFor(34);
      if (touch) {
        const controls = await templeTouchControls(page, context);
        await controls.move({ x: -1, y: 0, ms: 160 });
      } else {
        const start = (await readHuntProbe(page)).player.world;
        await clickWorldPoint(page, meadow, start, { x: start.x - 80, y: start.y });
        await page.clock.runFor(160);
      }
      const walking = (await readHuntProbe(page)).player;
      expect(walking.facing).toBe("west");
      expect(walking.animation.key).toBe("move");
      expect(walking.layers.map(({ part }) => part).sort()).toEqual([
        "body",
        "head",
        "shield",
        "weapon",
      ]);
      expect(walking.layers.every(({ flipX }) => flipX)).toBe(true);
      await page.clock.runFor(350);

      if (touch) await activate(button("坐下"));
      else await page.keyboard.press("Insert");
      await page.clock.runFor(34);
      const seated = (await readHuntProbe(page)).player;
      expect(seated.animation).toEqual({ key: "sit", frame: 0 });
      expect(seated.layers.map(({ part }) => part).sort()).toEqual(["body", "head"]);
      expect(seated.appearances).toEqual(armed.player.appearances);
      await openBag();
      await capture("hunt-inventory");
      await activate(closeBag);

      await page.reload();
      await page.clock.runFor(100);
      await openBag();
      await expect(gear(`${cap} 穿戴中`)).toBeVisible();
      await expect(gear(`${shield} 穿戴中`)).toBeVisible();
      await expect(gear(`${sword} 穿戴中`)).toBeVisible();
      await expect(dollPart("head")).toHaveAttribute("data-paper-doll-appearance", "leather-cap");
    });
  });
}
