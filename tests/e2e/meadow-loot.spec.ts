import { expect, test } from "@playwright/test";
import { grassRatCard, mineBlade, redPotion } from "../../src/domain/items";
import { meadow as meadowGround, type Point, thornBee } from "../../src/domain/meadow";
import { abandonedMine } from "../../src/domain/mine";
import type { CharacterSaveV2 } from "../../src/domain/save-format";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const save = {
  schemaVersion: 2,
  baseLevel: 2,
  baseExperience: 0,
  jobLevel: 2,
  jobExperience: 0,
  money: 9,
  equipped: { weapon: 2, armor: null },
  nextEquipmentId: 4,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: { [grassRatCard.id]: 2 },
    equipment: [
      { id: 2, kindId: mineBlade.id, refine: 2, sockets: [grassRatCard.id] },
      { id: 3, kindId: mineBlade.id, refine: 0, sockets: [null] },
    ],
  },
} satisfies CharacterSaveV2;

test("狩獵拾取短刀後死亡回城，重開保留兩把礦刀並接續發號", async ({ page }, info) => {
  test.setTimeout(120_000);
  await pauseHuntClock(page);
  // Reproduce drops without installing a production test hook.
  await page.addInitScript(() => {
    let seed = 1;
    Math.random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return ((seed >>> 0) / 2 ** 32) * 0.08;
    };
  });
  await page.goto("./?e2e");
  await page.evaluate((data) => localStorage.setItem("fakero:save", data), JSON.stringify(save));
  await page.reload();

  const meadow = page.getByRole("region", { name: "風車草原" });
  const pickup = page.getByRole("status");
  const southBank = { x: 225, y: 825 };
  const eastBank = { x: 900, y: 825 };
  const farBank = { x: 1080, y: 825 };

  async function walkMeadow(from: Point, destination: Point, ms: number) {
    await clickWorldPoint(page, meadowGround, from, destination);
    await page.clock.runFor(ms);
  }

  async function huntBee() {
    await page.clock.runFor(100);
    await meadow.getByRole("button", { name: "出發前往風車草原" }).click();
    await page.clock.runFor(100);
    await expect(page.getByRole("button", { name: "返回城鎮" })).toBeVisible();
    await walkMeadow(meadowGround.arrival, southBank, 1200);
    await walkMeadow(southBank, eastBank, 3200);
    await walkMeadow(eastBank, farBank, 1000);
    const {
      monsters,
      player: { canvas: player },
    } = await readHuntProbe(page);
    const [bee] = monsters
      .filter(
        ({ kind, onScreen, animation }) =>
          kind === thornBee.id && onScreen && animation.key !== "death",
      )
      .map(({ canvas }) => canvas)
      .sort(
        (a, b) =>
          Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y),
      );
    if (!bee) throw new Error("找不到刺蜂");
    await clickCanvas(page, bee);
    await page.clock.runFor(2600);
    await expect(pickup).toHaveText("拾取稀有物品 短刀");
  }

  await expect(meadow.getByText("鼠尾、草鼠卡、蜂針、短刀")).toBeVisible();
  await huntBee();
  await test.step("回城後到礦坑，讓入口外的兩隻礦甲蟲擊倒角色", async () => {
    const { player } = await readHuntProbe(page);
    // Head west past the drop location, then go around the southwest corner of the pillar.
    await clickCanvas(page, { x: 90, y: player.canvas.y });
    await page.clock.runFor(2300);
    const midBank = await readHuntProbe(page);
    await clickCanvas(page, { x: 150, y: midBank.player.canvas.y - 55 });
    await page.clock.runFor(2100);
    const { entrance } = await readHuntProbe(page);
    await clickCanvas(page, { x: 270, y: entrance.y });
    await page.clock.runFor(1400);
    await page.getByRole("button", { name: "返回城鎮" }).click();
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(100);
    await clickWorldPoint(page, abandonedMine, abandonedMine.arrival, { x: 800, y: 870 });
    await page.clock.runFor(1200);
    await page.keyboard.press("F1");
    const town = page.getByRole("heading", { name: "風車鎮" });
    for (let elapsed = 0; elapsed < 24_000 && !(await town.isVisible()); ) {
      const { healthRatio } = await readHuntProbe(page);
      const step = healthRatio <= 0.3 ? 24 : 100;
      await page.clock.runFor(step);
      elapsed += step;
    }
    await expect(town).toBeVisible();
    expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
    const overlay = page.locator("canvas.hero-death-overlay");
    await expect(overlay).toBeVisible();
    const sampleOverlay = () =>
      overlay.evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const { data } = context.getImageData(0, 0, element.width, element.height);
        let damagePixels = 0;
        const posePixels: number[] = [];
        for (let pixel = 0; pixel < data.length; pixel += 4) {
          const [r, g, b, a] = data.subarray(pixel, pixel + 4);
          if (a !== 255) continue;
          if (r === 255 && g === 192 && b === 175) damagePixels += 1;
          // These outline colors belong to the hero atlas and cannot come from the number.
          if ((r === 34 && g === 11 && b === 32) || (r === 39 && g === 0 && b === 43)) {
            posePixels.push(pixel);
          }
        }
        return { damagePixels, pose: posePixels.join(",") };
      });
    expect((await sampleOverlay()).damagePixels).toBeGreaterThan(12);
    const cels = new Set<string>();
    for (let cel = 0; cel < 3; cel += 1) {
      if (cel > 0) await page.clock.runFor(140);
      const image = await overlay.screenshot({ scale: "css" });
      cels.add((await sampleOverlay()).pose);
      await info.attach(`hero-death-${cel}`, { body: image, contentType: "image/png" });
    }
    expect(cels.size).toBe(3);

    // Town accepts a fresh departure while the last death cel is still visible.
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(50);
    await expect(overlay).toHaveCount(0);
    const reentry = await readHuntProbe(page);
    expect(reentry.healthRatio).toBe(1);
    expect(reentry.player.animation.key).toBe("idle");
  });
  await page.reload();

  async function expectBag(blades: string[]) {
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    const worn = page.getByRole("region", { name: "+2 礦刀 #2" });
    await expect(worn.getByRole("region", { name: "目前穿戴" }).getByText("草鼠卡")).toBeVisible();
    await page.getByRole("button", { name: "+0 礦刀 #3", exact: true }).click();
    const spare = page.getByRole("region", { name: "+0 礦刀 #3" });
    await expect(spare.getByRole("region", { name: "換穿後" }).getByText("空洞")).toBeVisible();
    await page.getByRole("button", { name: blades[0], exact: true }).click();
    const picked = page.getByRole("region", { name: blades[0] });
    await expect(picked.getByRole("region", { name: "換穿後" }).getByText("無洞")).toBeVisible();
    await page.getByRole("button", { name: "背包", exact: true }).click();
    const equipment = page.getByRole("list", { name: "裝備" }).getByRole("listitem");
    await expect(equipment).toHaveCount(2 + blades.length);
    await expect(equipment).toContainText(["+2 礦刀 #2 穿戴中", "+0 礦刀 #3", ...blades]);
  }

  await expectBag(["+0 短刀 #4"]);
  await page.getByRole("button", { name: "返回風車鎮" }).click();
  await huntBee();
  await page.reload();
  await expectBag(["+0 短刀 #4", "+0 短刀 #5"]);
});
