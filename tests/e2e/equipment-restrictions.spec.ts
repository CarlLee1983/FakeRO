import { expect, type Page } from "@playwright/test";
import { ironHammer, mineBlade, thickBackGreatsword, woodenShield } from "../../src/domain/items";
import type { CharacterSaveV4 } from "../../src/domain/save-format";
import { templeGatekeeper } from "../../src/domain/temple";
import { test } from "./gameplay-test";
import { pauseHuntClock } from "./hunt-clock";
import { readHuntProbe } from "./hunt-probe";
import { installCharacterSave, starterSave } from "./saved-character";
import { lockGatekeeper, walkTempleFrom } from "./temple-playthrough";

test.use({ viewport: { width: 960, height: 540 }, locale: "zh-TW" });

const shieldSave = {
  ...starterSave,
  baseLevel: 5,
  inventory: {
    ...starterSave.inventory,
    equipment: [
      ...starterSave.inventory.equipment,
      { id: 3, kindId: woodenShield.id, refine: 0, sockets: [] },
      { id: 4, kindId: thickBackGreatsword.id, refine: 0, sockets: [] },
    ],
  },
  equipped: { ...starterSave.equipped, shield: 3 },
  nextEquipmentId: 5,
} satisfies CharacterSaveV4;

function ironGuardSave(save: CharacterSaveV4): CharacterSaveV4 {
  return {
    ...save,
    job: "iron-guard",
    skills: { ...save.skills, basic: 9 },
    quests: { ...save.quests, ironGuardTrial: { status: "completed" } },
  };
}

async function openBag(page: Page) {
  await page.getByRole("button", { name: "背包", exact: true }).click();
  return page.getByRole("dialog", { name: "背包", exact: true });
}

test("等級足夠的初心者仍不能穿戴鐵衛的雙手劍", async ({ page }) => {
  await installCharacterSave(page, shieldSave);
  await page.goto("./");
  const bag = await openBag(page);
  await bag.getByRole("button", { name: "+0 厚背大劍 #4", exact: true }).click();
  const equip = bag.getByRole("button", { name: "穿戴 +0 厚背大劍 #4", exact: true });
  await expect(equip).toBeDisabled();
  await expect(equip).toHaveAccessibleDescription("目前職業無法穿戴。");
  await expect(bag.getByRole("button", { name: "+0 舊刀 #1 穿戴中", exact: true })).toBeVisible();
});

test("盾與雙手劍雙向互斥，卸下衝突部位後才可穿戴", async ({ page }) => {
  await installCharacterSave(page, ironGuardSave(shieldSave));
  await page.goto("./");
  const bag = await openBag(page);
  const button = (name: string) => bag.getByRole("button", { name, exact: true });
  const sword = "+0 厚背大劍 #4";
  const shield = "+0 木盾 #3";

  await button(sword).click();
  await expect(button(`穿戴 ${sword}`)).toBeDisabled();
  await expect(button(`穿戴 ${sword}`)).toHaveAccessibleDescription("請先卸下盾。");
  await button(`${shield} 穿戴中`).click();
  await button(`卸下 ${shield}`).click();
  await button(sword).click();
  await button(`穿戴 ${sword}`).click();
  await expect(button(`${sword} 穿戴中`)).toBeVisible();

  await button(shield).click();
  await expect(button(`穿戴 ${shield}`)).toBeDisabled();
  await expect(button(`穿戴 ${shield}`)).toHaveAccessibleDescription("請先卸下雙手武器。");
  await button(`${sword} 穿戴中`).click();
  await button(`卸下 ${sword}`).click();
  await button(shield).click();
  await button(`穿戴 ${shield}`).click();
  await expect(button(`${shield} 穿戴中`)).toBeVisible();
});

const combatSave = ironGuardSave({
  ...starterSave,
  baseLevel: 50,
  // DEX 71 pins both Lv.2 weapons to their shared 85 raw attack.
  stats: { ...starterSave.stats, dex: 71, vit: 16 },
  inventory: {
    ...starterSave.inventory,
    equipment: [
      ...starterSave.inventory.equipment,
      { id: 3, kindId: mineBlade.id, refine: 0, sockets: [] },
      { id: 4, kindId: ironHammer.id, refine: 0, sockets: [] },
    ],
  },
  nextEquipmentId: 5,
});

for (const { item, damage, interval } of [
  { item: "+0 礦刀 #3", damage: 54, interval: 1018 },
  { item: "+0 鐵錘 #4", damage: 75, interval: 1204 },
]) {
  test(`${item} 對大型守門者的普攻傷害與出手間隔`, async ({ page }) => {
    await pauseHuntClock(page);
    await installCharacterSave(page, combatSave);
    await page.goto("./?e2e&seed=7");
    await page.clock.runFor(500);
    const bag = await openBag(page);
    await bag.getByRole("button", { name: item, exact: true }).click();
    await bag.getByRole("button", { name: `穿戴 ${item}`, exact: true }).click();
    await expect(bag.getByRole("button", { name: `${item} 穿戴中`, exact: true })).toBeVisible();
    await bag.getByRole("button", { name: "關閉背包視窗" }).click();
    await page.getByRole("button", { name: "出發前往沉沒神殿", exact: true }).click();
    await page.clock.runFor(100);

    const walk = walkTempleFrom(page);
    for (const y of [935, 745, 555, 340, 300]) await walk({ x: 800, y });
    const gatekeeper = (await readHuntProbe(page)).monsters.find(
      ({ kind }) => kind === templeGatekeeper.id,
    );
    if (!gatekeeper) throw new Error("找不到守門者");
    await lockGatekeeper(page);

    const impacts = new Map<number, number | string>();
    for (let sample = 0; sample < 35 && impacts.size < 2; sample += 1) {
      await page.clock.runFor(100);
      for (const hit of (await readHuntProbe(page)).damageNumbers) {
        if (hit.target === gatekeeper.id) impacts.set(hit.appearedAtMs, hit.value);
      }
    }
    expect([...impacts.values()]).toEqual([damage, damage]);
    const [first, second] = impacts.keys();
    if (first === undefined || second === undefined) throw new Error("未觀察到兩次普攻命中");
    // Contacts run on animation frames, so allow two frames of clock quantization.
    expect(Math.abs(second - first - interval)).toBeLessThanOrEqual(34);
  });
}
