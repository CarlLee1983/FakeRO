import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { redPotion, straightSword } from "../../src/domain/items";
import { meadow as meadowGround, type Point, thornBee } from "../../src/domain/meadow";
import { abandonedMine, mineBeetle } from "../../src/domain/mine";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import type { HuntSceneSnapshot } from "../../src/game/hunt-probe";
import { test } from "./gameplay-test";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock, returnFromMeadowRats } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave, starterSave } from "./saved-character";

const save = {
  ...starterSave,
  // baseLevel 6 → HP ≈101 so mine-beetle charge (12) needs a similar hit count to the old ~100 HP kit.
  baseLevel: 6,
  baseExperience: 0,
  jobLevel: 2,
  jobExperience: 0,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 10, luk: 1 },
  money: 9,
  equipped: { ...starterSave.equipped, weapon: 2, armor: null },
  nextEquipmentId: 3,
  inventory: {
    materials: {},
    consumables: { [redPotion.id]: 3 },
    cards: {},
    equipment: [{ id: 2, kindId: straightSword.id, refine: 0, sockets: [] }],
  },
} satisfies CharacterSaveV4;

let fixtureBundle: Buffer | undefined;
const gameBundle = "**/assets/index-*.js";

async function openHuntPlaytest(page: Page, character = save, finalChargeHit = false) {
  await pauseHuntClock(page);
  await installCharacterSave(page, character);
  fixtureBundle ??= execFileSync(
    "bun",
    [
      "build",
      fileURLToPath(new URL("./fixtures/meadow-loot.ts", import.meta.url)),
      "--target=browser",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  await page.route(gameBundle, (route) =>
    route.fulfill({ contentType: "text/javascript", body: fixtureBundle }),
  );
  await page.goto(finalChargeHit ? "./?e2e&seed=7&final-charge-hit" : "./?e2e&seed=7");
}

const chargeDamageRatio = 12 / 101;

async function prepareLethalCharge(page: Page) {
  await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
  await page.clock.runFor(100);

  const advance = async (ms: number) => {
    await page.clock.runFor(ms);
    const frame = await readHuntProbe(page);
    const beetle = frame.monsters.find(({ id }) => id === 0);
    if (!beetle?.onScreen) throw new Error("找不到南側礦甲蟲");
    return { ...frame, beetle };
  };
  const walk = (from: Point, to: Point) => clickWorldPoint(page, abandonedMine, from, to);

  let frame = await advance(16);
  await walk(frame.player.world, { x: 800, y: 946 });
  frame = await advance(700);
  await clickCanvas(page, frame.beetle.canvas);
  for (let elapsed = 0; !frame.beetle.injured && elapsed < 3000; elapsed += 32) {
    frame = await advance(32);
  }
  expect(frame.beetle.injured).toBe(true);

  // Cancel the attack on clear ground so the provoked beetle can hurt the character.
  await walk(frame.player.world, { x: 800, y: 948 });
  for (let elapsed = 0; frame.healthRatio > chargeDamageRatio && elapsed < 32_000; elapsed += 64) {
    frame = await advance(64);
  }
  expect(frame.healthRatio).toBeLessThanOrEqual(chargeDamageRatio);

  // Stay within charge range while it chases along the clear southern aisle.
  const east = frame.player.world.x >= frame.beetle.world.x;
  const nearSide = east ? 1060 : 540;
  const farSide = east ? 540 : 1060;
  for (const waypoint of [
    { x: nearSide, y: 948 },
    { x: nearSide, y: 780 },
    { x: farSide, y: 780 },
    { x: farSide, y: 948 },
  ]) {
    if (frame.beetle.windup?.kind === "charge") break;
    let walking = false;
    for (
      let elapsed = 0;
      frame.beetle.windup?.kind !== "charge" &&
      Math.hypot(frame.player.world.x - waypoint.x, frame.player.world.y - waypoint.y) > 3 &&
      elapsed < 6000;
      elapsed += 32
    ) {
      const { player, beetle } = frame;
      const gap = Math.hypot(player.world.x - beetle.world.x, player.world.y - beetle.world.y);
      if (walking && gap > 105) {
        await clickCanvas(page, player.canvas);
        walking = false;
      } else if (!walking && gap < 88) {
        await walk(player.world, waypoint);
        walking = true;
      }
      frame = await advance(32);
    }
  }
  const windup = frame.beetle.windup;
  if (windup?.kind !== "charge") throw new Error("礦甲蟲未對追擊中的角色蓄力");
  // Move toward the beetle during windup so the next lock starts a swing before impact.
  await walk(frame.player.world, {
    x: frame.beetle.world.x + windup.facing.x * 36,
    y: frame.beetle.world.y + windup.facing.y * 36,
  });
  frame = await advance(mineBeetle.attackPattern.windupMs - 48);
  expect(frame.beetle.windup?.kind).toBe("charge");
  return frame;
}

test("狩獵拾取蜂針後回到存點復活，重開保留素材堆疊", async ({ page }, info) => {
  test.setTimeout(180_000);
  await openHuntPlaytest(page, save, true);

  const meadow = page.getByRole("region", { name: "風車草原" });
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
    const westBank = { x: 225, y: 700 };
    await walkMeadow(meadowGround.arrival, westBank, 600);
    await walkMeadow((await readHuntProbe(page)).player.world, southBank, 700);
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
      .sort(
        (a, b) =>
          Math.hypot(a.canvas.x - player.x, a.canvas.y - player.y) -
          Math.hypot(b.canvas.x - player.x, b.canvas.y - player.y),
      );
    if (!bee) throw new Error("找不到刺蜂");
    await clickCanvas(page, { x: bee.canvas.x, y: bee.canvas.y - 12 });
    let hunt = await readHuntProbe(page);
    for (let tick = 0; tick < 60 && hunt.drops.length === 0; tick += 1) {
      await page.clock.runFor(200);
      hunt = await readHuntProbe(page);
    }
    const [drop] = hunt.drops;
    if (!drop) {
      const target = hunt.monsters.find(({ id }) => id === bee.id);
      throw new Error(`未找到蜂針掉落 ${JSON.stringify({ player: hunt.player, bee: target })}`);
    }
    expect(hunt.drops).toHaveLength(1);
    await clickCanvas(page, drop);
    await page.clock.runFor(600);
    expect((await readHuntProbe(page)).drops).toHaveLength(0);
    await returnFromMeadowRats(page);
    await page.getByRole("button", { name: "返回城鎮" }).click();
  }

  await expect(meadow.getByText("鼠尾、草鼠卡、蜂針")).toBeVisible();
  await huntBee();
  // Reload the saved loot before starting the independent, seeded Mine encounter.
  await page.reload();
  await page.clock.runFor(100);
  await test.step("回城後到礦坑，讓礦甲蟲的衝撞擊倒角色", async () => {
    const frame = await prepareLethalCharge(page);
    // Read the existing probe synchronously when the real overlay is attached.
    await page.evaluate(() => {
      const host = document.querySelector(".game-canvas");
      if (!host) throw new Error("找不到遊戲容器");
      const append = host.append;
      host.append = (...nodes) => {
        append.apply(host, nodes);
        for (const node of nodes) {
          if (
            !(node instanceof HTMLCanvasElement) ||
            !node.classList.contains("hero-death-overlay")
          ) {
            continue;
          }
          Reflect.deleteProperty(host, "append");
          node.dataset.terminalHuntProbe = JSON.stringify(window.__huntProbe?.() ?? null);
          node.dataset.townAtHandoff = String(document.querySelector(".town") !== null);
        }
      };
    });
    await clickCanvas(page, frame.beetle.canvas);
    let cast = await readHuntProbe(page);
    for (let elapsed = 0; cast.player.animation.key !== "attack" && elapsed < 48; elapsed += 8) {
      await page.clock.runFor(8);
      cast = await readHuntProbe(page);
    }
    const castAt = await page.evaluate(() => performance.now());
    expect(cast.player.animation).toEqual({ key: "attack", frame: 0 });
    expect(cast.healthRatio).toBeLessThanOrEqual(chargeDamageRatio);
    expect(cast.damageNumbers.filter(({ target }) => target !== "player")).toHaveLength(0);

    const town = page.getByRole("heading", { name: "風車鎮" });
    const atCastAge = async (age: number) => {
      const now = await page.evaluate(() => performance.now());
      await page.clock.runFor(age - (now - castAt));
    };
    const revive = page.getByRole("button", { name: "回到存點" });
    const overlay = page.locator("canvas.hero-death-overlay");
    // Observe the last live hunt frame before the death animation takes over.
    for (let elapsed = 0; elapsed < 96 && !(await overlay.isVisible()); elapsed += 8) {
      await page.clock.runFor(8);
    }
    await expect(revive).toBeVisible();
    await expect(town).toHaveCount(0);
    expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("data-town-at-handoff", "false");
    const terminal = JSON.parse(
      (await overlay.getAttribute("data-terminal-hunt-probe")) ?? "null",
    ) as HuntSceneSnapshot | null;
    const attacker = terminal?.monsters.find(({ id }) => id === frame.beetle.id);
    if (!attacker) throw new Error("找不到致死攻擊的礦甲蟲");
    expect(attacker.windup).toBeNull();
    expect(attacker.animation).toEqual({ key: "attack", frame: 1 });
    expect(attacker.facing).toBe(frame.beetle.facing);
    expect(terminal?.player.animation).toEqual({ key: "death", frame: 0 });
    expect(terminal?.damageNumbers).toContainEqual({
      target: "player",
      value: 12,
      appearedAtMs: terminal?.timeMs,
    });
    const sampleOverlay = () =>
      overlay.evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const { data } = context.getImageData(0, 0, element.width, element.height);
        let damagePixels = 0;
        let hitPixels = 0;
        let flashPixels = 0;
        let visiblePixels = 0;
        const posePixels: number[] = [];
        for (let pixel = 0; pixel < data.length; pixel += 4) {
          const [r, g, b, a] = data.subarray(pixel, pixel + 4);
          if (a) visiblePixels += 1;
          if (a !== 255) continue;
          if (r === 255 && g === 192 && b === 175) damagePixels += 1;
          if (r === 255 && g === 244 && b === 189) hitPixels += 1;
          if (r === 255 && g === 255 && b === 255) flashPixels += 1;
          // These outline colors belong to the hero atlas and cannot come from the number.
          if ((r === 34 && g === 11 && b === 32) || (r === 39 && g === 0 && b === 43)) {
            posePixels.push(pixel);
          }
        }
        return {
          damagePixels,
          hitPixels,
          flashPixels,
          visiblePixels,
          pose: posePixels.join(","),
        };
      });
    if (!terminal) throw new Error("找不到倒地前的場景快照");
    const contactPixels = await overlay.evaluate(
      async (element: HTMLCanvasElement, { attacker, player }) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const loadAtlas = async (name: string) => {
          const path = `assets/art/atlases/${name}`;
          const [metadata, image] = await Promise.all([
            fetch(`${path}.json`).then((response) => response.json()),
            fetch(`${path}.png`).then(async (response) => createImageBitmap(await response.blob())),
          ]);
          return { metadata, image };
        };
        const [beetle, hero] = await Promise.all([loadAtlas("mine-beetle"), loadAtlas("hero")]);
        const reference = document.createElement("canvas");
        reference.width = element.width;
        reference.height = element.height;
        const painter = reference.getContext("2d");
        if (!painter) throw new Error("無法取樣倒地圖集");
        const pixels = (surface: CanvasRenderingContext2D) =>
          new Uint32Array(surface.getImageData(0, 0, element.width, element.height).data.buffer);
        const drawCel = (
          atlas: typeof beetle,
          name: string,
          canvas: Point,
          rotation: number,
          flipX: boolean,
          scale = 1,
        ) => {
          const { frame, pivot } = atlas.metadata.frames[name];
          painter.save();
          painter.imageSmoothingEnabled = false;
          painter.translate(canvas.x, canvas.y);
          painter.rotate(rotation);
          painter.scale(flipX ? -scale : scale, scale);
          const { x, y, w, h } = frame;
          painter.drawImage(atlas.image, x, y, w, h, -pivot.x * w, -pivot.y * h, w, h);
          painter.restore();
        };
        const beetleRow = attacker.facing === "north" ? "north" : "south";
        const rotation = attacker.facing === "east" ? 0.22 : attacker.facing === "west" ? -0.22 : 0;
        const beetleCel = (index: number) => {
          painter.clearRect(0, 0, reference.width, reference.height);
          drawCel(
            beetle,
            `${beetleRow}/attack/${index}`,
            attacker.canvas,
            rotation,
            attacker.facing === "west",
          );
          return pixels(painter);
        };
        const windup = beetleCel(0);
        const contact = beetleCel(1);
        const recovery = beetleCel(2);
        const heroRow = {
          south: "south",
          southeast: "south-east",
          southwest: "south-east",
          east: "east",
          west: "east",
          north: "north",
          northeast: "north-east",
          northwest: "north-east",
        }[player.facing];
        const heroCels = [0, 1, 2].map((index) => {
          painter.clearRect(0, 0, reference.width, reference.height);
          drawCel(
            hero,
            `${heroRow}/death/${index}`,
            player.canvas,
            0,
            player.facing.endsWith("west"),
            1.25,
          );
          return pixels(painter);
        });
        const rendered = pixels(context);
        beetle.image.close();
        hero.image.close();
        // A contact pixel can cover the fallen hero. Discard it only if another cel has the same color there.
        const matches: [number, number][] = [];
        for (const [index, pixel] of contact.entries()) {
          if (
            pixel >>> 24 === 255 &&
            pixel === rendered[index] &&
            pixel !== windup[index] &&
            pixel !== recovery[index] &&
            heroCels.every((cel) => pixel !== cel[index])
          ) {
            matches.push([index, pixel]);
          }
        }
        return matches;
      },
      { attacker, player: terminal.player },
    );
    const first = await sampleOverlay();
    expect(contactPixels.length).toBeGreaterThan(15);
    expect(first.damagePixels).toBeGreaterThan(12);
    expect(first.hitPixels).toBe(0);
    expect(first.flashPixels).toBe(0);
    const cels = new Set<string>();
    async function recordCel(index: number, pose: string) {
      cels.add(pose);
      const image = await overlay.screenshot({ scale: "css" });
      await info.attach(`hero-death-${index}`, { body: image, contentType: "image/png" });
    }
    await recordCel(0, first.pose);
    await atCastAge(96);
    expect((await sampleOverlay()).hitPixels).toBe(0);
    let hit = await sampleOverlay();
    for (let age = 112; age <= 176 && hit.flashPixels <= 100; age += 16) {
      await atCastAge(age);
      hit = await sampleOverlay();
    }
    expect(hit.hitPixels).toBeGreaterThan(20);
    expect(hit.flashPixels).toBeGreaterThan(100);
    await info.attach("final-monster-hit", {
      body: await overlay.screenshot({ scale: "css" }),
      contentType: "image/png",
    });
    await atCastAge(208);
    expect((await sampleOverlay()).flashPixels).toBeGreaterThan(100);
    await atCastAge(260);
    const afterFlash = await sampleOverlay();
    const remainingContactPixels = await overlay.evaluate(
      (element: HTMLCanvasElement, contactPixels) => {
        const context = element.getContext("2d");
        if (!context) throw new Error("無法取樣倒地畫面");
        const { data } = context.getImageData(0, 0, element.width, element.height);
        const pixels = new Uint32Array(data.buffer);
        return contactPixels.filter(([index, pixel]) => pixels[index] === pixel).length;
      },
      contactPixels,
    );
    // A few matching pixels can come from the overlapping damage text.
    expect(remainingContactPixels).toBeLessThan(contactPixels.length * 0.15);
    expect(afterFlash.hitPixels).toBeGreaterThan(20);
    expect(afterFlash.flashPixels).toBe(0);
    await recordCel(1, afterFlash.pose);
    await atCastAge(380);
    await recordCel(2, (await sampleOverlay()).pose);
    expect(cels.size).toBe(3);

    // The last monster numbers outlive the hero's immediate lethal number.
    await atCastAge(976);
    expect((await sampleOverlay()).visiblePixels).toBeGreaterThan(20);
    await atCastAge(1040);
    await expect(overlay).toHaveCount(0);

    await expect(town).toHaveCount(0);
    await revive.click();
    await page.getByRole("button", { name: "出發前往廢棄礦坑" }).click();
    await page.clock.runFor(50);
    await expect(overlay).toHaveCount(0);
    const reentry = await readHuntProbe(page);
    expect(reentry.healthRatio).toBeCloseTo(50 / 101);
    expect(reentry.player.animation.key).toBe("idle");
  });
  await page.reload();

  async function expectBag(needles: number) {
    const bench = page.getByRole("region", { name: "裝備工作桌" });
    await page.getByRole("button", { name: "裝備工作桌" }).click();
    await bench.getByRole("button", { name: "背包", exact: true }).click();
    const materials = bench.getByRole("region", { name: "素材", exact: true });
    await expect(materials.getByText("蜂針", { exact: true })).toBeVisible();
    await expect(materials.getByRole("definition")).toHaveText(String(needles));
  }

  await expectBag(1);
  await page.getByRole("button", { name: "返回風車鎮" }).click();
  await huntBee();
  await page.unroute(gameBundle);
  await page.reload();
  await expectBag(2);
});

for (const zoom of [1, 2] as const) {
  test(`倒下後按回到存點才復活，保留經驗並以一半 HP 再出發（${zoom}×）`, async ({ page }) => {
    test.setTimeout(120_000);
    await openHuntPlaytest(page, { ...save, baseExperience: 30, jobExperience: 10 });
    const depart = page.getByRole("button", { name: "出發前往廢棄礦坑" });
    const baseExp = page.getByRole("progressbar", { name: "Base 經驗" });
    const jobExp = page.getByRole("progressbar", { name: "Job 經驗" });
    const initialBaseExp = await baseExp.getAttribute("value");
    const initialJobExp = await jobExp.getAttribute("value");
    await prepareLethalCharge(page);
    if (zoom === 2) {
      const zoomControl = page.getByRole("button", { name: /^獵場縮放 / });
      await zoomControl.click();
      await zoomControl.click();
      await page.clock.runFor(16);
    }
    const beforeDeath = await readHuntProbe(page);
    expect(beforeDeath.camera.zoom).toBe(zoom);
    await page.clock.runFor(128);
    const town = page.getByRole("heading", { name: "風車鎮" });
    const revive = page.getByRole("button", { name: "回到存點" });
    await expect(revive).toBeVisible();
    await expect(revive).toBeFocused();
    await expect(town).toHaveCount(0);
    expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
    const overlay = page.locator("canvas.hero-death-overlay");
    await expect(overlay).toBeVisible();
    await page.clock.runFor(176);
    // The lethal player-hit glyph persists over the death animation.
    const damage = await overlay.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext("2d");
      if (!context) throw new Error("無法取樣倒地畫面");
      const { data } = context.getImageData(0, 0, element.width, element.height);
      let count = 0;
      let sumX = 0;
      let sumY = 0;
      for (let pixel = 0; pixel < data.length; pixel += 4) {
        const r = data[pixel];
        const g = data[pixel + 1];
        const b = data[pixel + 2];
        const a = data[pixel + 3];
        if (r === 255 && g === 192 && b === 175 && a !== undefined && a >= 200) {
          const index = pixel / 4;
          count += 1;
          sumX += index % element.width;
          sumY += Math.floor(index / element.width);
        }
      }
      return { count, centerX: sumX / count, centerY: sumY / count };
    });
    expect(damage.count).toBeGreaterThan(100 * zoom * zoom);
    const { x, y } = beforeDeath.player.canvas;
    expect(Math.abs(damage.centerX - x)).toBeLessThan(30 * zoom);
    expect((y - damage.centerY) / zoom).toBeGreaterThan(55);
    expect((y - damage.centerY) / zoom).toBeLessThan(90);
    await page.clock.fastForward(5000);
    await page.keyboard.press("Escape");
    await expect(revive).toBeVisible();
    await expect(town).toHaveCount(0);
    await revive.click();
    await expect(town).toBeVisible();
    await expect(page.getByText("50 / 101", { exact: true })).toBeVisible();
    await expect(page.locator("dd").filter({ hasText: /^[1-9]\d* \/ 23$/ })).toBeVisible();
    expect(await baseExp.getAttribute("value")).toBe(initialBaseExp);
    expect(await jobExp.getAttribute("value")).toBe(initialJobExp);
    await depart.click();
    await page.clock.runFor(50);
    await expect(overlay).toHaveCount(0);
    expect((await readHuntProbe(page)).healthRatio).toBeCloseTo(50 / 101);
  });
}
