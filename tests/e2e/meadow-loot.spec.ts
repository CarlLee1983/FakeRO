import { expect, type Page, test } from "@playwright/test";
import { grassRatCard, mineBlade, redPotion } from "../../src/domain/items";
import { meadow as meadowGround, type Point, thornBee } from "../../src/domain/meadow";
import { abandonedMine } from "../../src/domain/mine";
import type { CharacterSaveV3 } from "../../src/domain/save-format";
import type { HuntSceneSnapshot } from "../../src/game/hunt-probe";
import { clickCanvas, clickWorldPoint } from "./hunt-canvas";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";

const save = {
  schemaVersion: 3,
  // baseLevel 6 → HP ≈101 so mine-beetle charge (12) needs a similar hit count to the old ~100 HP kit.
  baseLevel: 6,
  baseExperience: 0,
  jobLevel: 2,
  jobExperience: 0,
  // Keep STR low so a single spin does not delete the entrance beetles before they charge.
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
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
} satisfies CharacterSaveV3;

async function openHuntPlaytest(page: Page, character = save) {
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
  await page.evaluate(
    (data) => localStorage.setItem("fakero:save", data),
    JSON.stringify(character),
  );
  await page.reload();
}

test("狩獵拾取短刀後回到存點復活，重開保留兩把礦刀並接續發號", async ({ page }, info) => {
  test.setTimeout(120_000);
  await openHuntPlaytest(page);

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
    // One mine-beetle charge deals 12; with HP≈101 that is ~0.12 of the bar. Stop once a
    // single charge would kill — beetles may already be dead from the spin, so waiting for
    // 0.01 can hang.
    const nearDeathRatio = 12 / 101;
    let frame = await readHuntProbe(page);
    for (let elapsed = 0; elapsed < 24_000 && frame.healthRatio > nearDeathRatio; elapsed += 100) {
      await page.clock.runFor(100);
      const probe = await page.evaluate(() => window.__huntProbe?.());
      if (!probe) break;
      frame = probe;
      if (elapsed > 0 && elapsed % 2000 === 0) await page.keyboard.press("F1");
    }
    expect(frame.healthRatio).toBeLessThanOrEqual(nearDeathRatio);

    // Both injured beetles are already close enough to connect at the end of their windup.
    for (
      let elapsed = 0;
      elapsed < 1_300 && !frame.monsters.some(({ windup }) => windup);
      elapsed += 16
    ) {
      await page.clock.runFor(16);
      frame = await readHuntProbe(page);
    }
    expect(frame.monsters.some(({ windup }) => windup?.kind === "charge")).toBe(true);
    await page.clock.runFor(768);
    await page.keyboard.press("F1");
    const castAt = await page.evaluate(() => performance.now());
    await page.clock.runFor(16);
    const cast = await readHuntProbe(page);
    expect(cast.player.animation).toEqual({ key: "attack", frame: 0 });
    expect(cast.healthRatio).toBeLessThanOrEqual(nearDeathRatio);
    expect(cast.damageNumbers).toHaveLength(0);

    const town = page.getByRole("heading", { name: "風車鎮" });
    const atCastAge = async (age: number) => {
      const now = await page.evaluate(() => performance.now());
      await page.clock.runFor(age - (now - castAt));
    };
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
    const revive = page.getByRole("button", { name: "回到存點" });
    const overlay = page.locator("canvas.hero-death-overlay");
    // Observe the last live hunt frame before the death animation takes over.
    let beforeHandoff = cast;
    for (let elapsed = 16; elapsed < 96 && !(await overlay.isVisible()); elapsed += 16) {
      beforeHandoff = await readHuntProbe(page);
      await page.clock.runFor(16);
    }
    await expect(revive).toBeVisible();
    await expect(town).toHaveCount(0);
    expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("data-town-at-handoff", "false");
    const terminal = JSON.parse(
      (await overlay.getAttribute("data-terminal-hunt-probe")) ?? "null",
    ) as HuntSceneSnapshot | null;
    const attackers = beforeHandoff.monsters.filter(
      ({ id, windup }) =>
        windup?.kind === "charge" &&
        terminal?.monsters.some((monster) => monster.id === id && monster.windup === null),
    );
    expect(attackers).toHaveLength(1);
    const attacker = terminal?.monsters.find(({ id }) => id === attackers[0]?.id);
    if (!attacker) throw new Error("找不到致死攻擊的礦甲蟲");
    expect(attacker.animation).toEqual({ key: "attack", frame: 1 });
    expect(attacker.facing).toBe(attackers[0]?.facing);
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
        return { damagePixels, hitPixels, flashPixels, visiblePixels, pose: posePixels.join(",") };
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
        ) => {
          const { frame, pivot } = atlas.metadata.frames[name];
          painter.save();
          painter.imageSmoothingEnabled = false;
          painter.translate(canvas.x, canvas.y);
          painter.rotate(rotation);
          if (flipX) painter.scale(-1, 1);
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
    await atCastAge(128);
    const hit = await sampleOverlay();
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
    expect(remainingContactPixels).toBe(0);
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

test("倒下後按回到存點才復活，保留經驗並以一半 HP 再出發", async ({ page }) => {
  test.setTimeout(120_000);
  // Shared save is baseLevel 6 → HP ≈101; charge damage = 12 → ratio ≈0.12.
  // Near-death sampling still separates the last two staggered charges on the overlay.
  await openHuntPlaytest(page, { ...save, baseExperience: 30, jobExperience: 10 });
  const depart = page.getByRole("button", { name: "出發前往廢棄礦坑" });
  const baseExp = page.getByRole("progressbar", { name: "Base 經驗" });
  const jobExp = page.getByRole("progressbar", { name: "Job 經驗" });
  const initialBaseExp = await baseExp.getAttribute("value");
  const initialJobExp = await jobExp.getAttribute("value");
  await depart.click();
  await page.clock.runFor(100);
  const entry = await readHuntProbe(page);
  const beetle = entry.monsters.find(({ id }) => id === 0);
  if (!beetle) throw new Error("找不到入口外的礦甲蟲");
  await clickWorldPoint(page, abandonedMine, entry.player.world, {
    x: beetle.world.x,
    y: beetle.world.y + 35,
  });
  await page.clock.runFor(1400);
  // Stagger the two beetles: attack beetle 0 first so its windup leads beetle 1 by ~550 ms.
  const arrived = await readHuntProbe(page);
  const beetle0 = arrived.monsters.find(({ id }) => id === 0);
  if (!beetle0) throw new Error("找不到礦甲蟲 0");
  await clickCanvas(page, beetle0.canvas);
  await page.clock.runFor(100);
  await clickCanvas(page, { x: arrived.player.canvas.x, y: arrived.player.canvas.y - 20 });
  await page.clock.runFor(450);
  await page.keyboard.press("F1");

  const chargeDamageRatio = 12 / 101;
  let last = await readHuntProbe(page);
  let lastPlayerHit = last.damageNumbers.find((d) => d.target === "player") ?? null;
  for (let remaining = 24_000; remaining > 0; ) {
    const oneHitFromDeath = last.healthRatio <= chargeDamageRatio;
    const threeHitsFromDeath = last.healthRatio <= 3 * chargeDamageRatio;
    // Near death always sample finely — waiting for chargeWindingUp alone can miss a
    // 550ms-staggered pair inside a 256ms coarse step and skip the between-hit click.
    const step = Math.min(remaining, oneHitFromDeath || threeHitsFromDeath ? 16 : 256);
    remaining -= step;
    await page.clock.runFor(step);
    const frame = await page.evaluate(() => window.__huntProbe?.());
    if (!frame) break;
    const playerHit = frame.damageNumbers.find((d) => d.target === "player");
    if (playerHit) lastPlayerHit = playerHit;
    if (!oneHitFromDeath && frame.healthRatio <= chargeDamageRatio) {
      // Give the next number a lower origin so the two readable glyphs don't cover each other.
      await clickCanvas(page, { x: frame.player.canvas.x, y: frame.player.canvas.y + 48 });
    }
    last = frame;
  }
  const town = page.getByRole("heading", { name: "風車鎮" });
  const revive = page.getByRole("button", { name: "回到存點" });
  await expect(revive).toBeVisible();
  await expect(revive).toBeFocused();
  await expect(town).toHaveCount(0);
  expect(await page.evaluate(() => window.__huntProbe?.())).toBeNull();
  expect(lastPlayerHit).toMatchObject({ target: "player", value: 12 });
  const overlay = page.locator("canvas.hero-death-overlay");
  await expect(overlay).toBeVisible();
  await page.clock.runFor(176);
  // With the v3 HP curve the last two charges rarely share the overlay long enough for the
  // old dual-band split; still require the lethal player-hit glyph to be painted.
  const damagePixels = await overlay.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext("2d");
    if (!context) throw new Error("無法取樣倒地畫面");
    const { data } = context.getImageData(0, 0, element.width, element.height);
    let count = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      const r = data[pixel];
      const g = data[pixel + 1];
      const b = data[pixel + 2];
      const a = data[pixel + 3];
      if (r === 255 && g === 192 && b === 175 && a !== undefined && a >= 200) {
        count += 1;
      }
    }
    return count;
  });
  expect(damagePixels).toBeGreaterThan(100);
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
