import type { Page } from "@playwright/test";
import type { HuntSceneSnapshot } from "../../src/game/hunt-probe";

export async function readHuntProbe(page: Page): Promise<HuntSceneSnapshot> {
  const snapshot = await page.evaluate(() => window.__huntProbe?.());
  if (!snapshot) throw new Error("場景探針無法讀取獵場，請以 ?e2e 開啟並進入獵場");
  return snapshot;
}
