import type { Page } from "@playwright/test";
import { createCharacter } from "../../src/domain/character";
import { type CharacterSaveV4, saveCharacter } from "../../src/domain/save-format";

export const starterSave = saveCharacter(createCharacter());

export const gameplaySlotKey = "fakero:slot:1";
export const gameplayCharacterId = "00000000-0000-4000-8000-000000000001";
export const gameplaySaveKey = `${gameplaySlotKey}:${gameplayCharacterId}:fakero:save`;

export async function installCharacterSave(page: Page, save: CharacterSaveV4) {
  await page.addInitScript(
    ({ key, stored }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, stored);
    },
    { key: gameplaySaveKey, stored: JSON.stringify(save) },
  );
}
