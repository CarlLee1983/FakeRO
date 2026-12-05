import type { Page } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { type CharacterSaveV4, saveCharacter } from "../../src/domain/save-format";

export const starterSave = saveCharacter(createCharacter());

export async function installCharacterSave(page: Page, save: CharacterSaveV4) {
  await page.addInitScript((initialSave) => {
    if (!localStorage.getItem("fakero:save")) {
      localStorage.setItem("fakero:save", JSON.stringify(initialSave));
    }
  }, save);
}
