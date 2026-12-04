import type { Page } from "@playwright/test";
import type { CharacterSaveV3 } from "../../src/domain/save-format";

export async function installCharacterSave(page: Page, save: CharacterSaveV3) {
  await page.addInitScript((initialSave) => {
    if (!localStorage.getItem("fakero:save")) {
      localStorage.setItem("fakero:save", JSON.stringify(initialSave));
    }
  }, save);
}
