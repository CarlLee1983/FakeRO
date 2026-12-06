import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { finishCharacterCreation } from "./gameplay-test";

const manual = readFileSync(new URL("../../docs/playtest/milestone-4.md", import.meta.url), "utf8");
const commands = Array.from(
  manual.matchAll(/^```js\r?\n(localStorage\.setItem\(\s*"fakero:save",[\s\S]*?)^```\r?$/gm),
  ([, command]) => command,
);

test("M4 手冊的三個存檔均提示開新角色", async ({ page }) => {
  expect(commands).toHaveLength(3);
  await page.goto("./?e2e");
  for (const command of commands) {
    if (!command) throw new Error("缺少手冊存檔指令");
    await Promise.all([page.waitForEvent("framenavigated"), page.evaluate(command)]);
    await expect(page.getByRole("heading", { name: "舊版存檔，請開新角色" })).toBeVisible();
  }
  await page.getByRole("button", { name: "開新角色" }).click();
  await finishCharacterCreation(page);
  await expect(page.getByRole("heading", { name: "風車鎮", exact: true })).toBeVisible();
  await expect(page.getByText("Base 等級 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Job 等級 1", { exact: true })).toBeVisible();
});
