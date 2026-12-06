import { test as base, type Page } from "@playwright/test";
import { gameplayCharacterId, gameplaySlotKey, starterSave } from "./saved-character";

declare global {
  interface Window {
    gameplayStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> & {
      keyFor(key: string): string;
    };
  }
}

// Gameplay scenarios resume a known roster character. Roster and migration specs use
// Playwright's unseeded test so they exercise the first-visit entry point.
export const test = base.extend<{ autoEnter: boolean }>({
  context: async ({ context }, use) => {
    await context.addInitScript(
      ({ starter, slotKey, id }) => {
        const keyFor = (key: string) => `${slotKey}:${id}:${key}`;
        window.gameplayStorage = {
          keyFor,
          getItem: (key) => localStorage.getItem(keyFor(key)),
          setItem: (key, value) => localStorage.setItem(keyFor(key), value),
          removeItem: (key) => localStorage.removeItem(keyFor(key)),
        };
        // Seed after page init scripts can supply scenario progress and before the app reads it.
        document.addEventListener("readystatechange", () => {
          if (document.readyState !== "interactive" || localStorage.getItem(slotKey)) return;
          if (!window.gameplayStorage.getItem("fakero:save")) {
            window.gameplayStorage.setItem("fakero:save", starter);
          }
          localStorage.setItem(slotKey, JSON.stringify({ status: "occupied", id, name: "試玩者" }));
        });
      },
      { starter: JSON.stringify(starterSave), slotKey: gameplaySlotKey, id: gameplayCharacterId },
    );
    await use(context);
  },
  autoEnter: [true, { option: true }],
  page: async ({ autoEnter, page }, use) => {
    const enter = enterTownButton(page);
    if (autoEnter) await page.addLocatorHandler(enter, () => enter.click());
    await use(page);
  },
});

export function enterTownButton(page: Page) {
  return page.getByRole("button", { name: "進入城鎮", exact: true });
}

export async function finishCharacterCreation(page: Page) {
  await page.getByRole("textbox", { name: "角色名字" }).fill("試玩者");
  const next = page.getByRole("button", { name: "下一步", exact: true });
  await next.click();
  await next.click();
  await page.getByRole("button", { name: "建立角色並進城", exact: true }).click();
}
