import { createDefaultProgression } from "../domain/character-progression";
import { firstAid } from "../domain/first-aid";
import { emptyEquipped } from "../domain/inventory";
import {
  beeStinger,
  grassRatCard,
  ironShieldS1,
  linenClothes,
  mineBladeS1,
  oldBlade,
  oreBeetleCard,
  ratTail,
  redPotion,
  thickBackGreatsword,
  tidePriestCard,
} from "../domain/items";
import { grassRat } from "../domain/meadow";
import type { CharacterSaveV4 } from "../domain/save-format";
import type { GameSession } from "./game-session";

export const primary = "fakero:save";
export const backup = "fakero:save-backup";

export function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

export function killRat(session: GameSession) {
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "kill",
        target: 0,
        kind: grassRat.id,
        position: { x: 0, y: 0 },
        reward: grassRat.reward,
        drops: [],
      },
    ],
  });
}

export const startingEquipment = { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] } as const;
export const progression = createDefaultProgression();
const startingLinen = { id: 2, kindId: linenClothes.id, refine: 0, sockets: [] } as const;
export const startingInventory = {
  materials: {},
  consumables: { [redPotion.id]: 3 },
  cards: {},
  equipment: [startingEquipment, startingLinen],
};
export const startingReferences = {
  equipped: { ...emptyEquipped, weapon: 1, armor: 2 },
  nextEquipmentId: 3,
};

export const defaultStats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 } as const;

export const savedProgress = {
  schemaVersion: 4,
  ...progression,
  stats: defaultStats,
  baseLevel: 2,
  baseExperience: 16,
  jobLevel: 2,
  jobExperience: 4,
  money: 9,
  inventory: {
    ...startingInventory,
    materials: { [ratTail.id]: 2, [beeStinger.id]: 1 },
    consumables: { [redPotion.id]: 1 },
    cards: { [grassRatCard.id]: 2 },
    equipment: [
      startingEquipment,
      { id: 2, kindId: mineBladeS1.id, refine: 2, sockets: [tidePriestCard.id] },
    ],
  },
  equipped: { ...emptyEquipped, weapon: 1, armor: null },
  nextEquipmentId: 3,
} satisfies CharacterSaveV4;

export const validBackup = JSON.stringify(savedProgress);

export const activeTrialSave: CharacterSaveV4 = {
  ...savedProgress,
  jobLevel: 10,
  jobExperience: 0,
  skills: { ...progression.skills, basic: 9 },
  quests: {
    firstAid: { status: "in-progress", step: "defeat-grass-rats", kills: 3 },
    ironGuardTrial: { status: "in-progress", step: "clear-trial" },
  },
};

export const ironGuardSave: CharacterSaveV4 = {
  ...savedProgress,
  job: "iron-guard",
  baseLevel: 16,
  jobLevel: 5,
  jobExperience: 0,
  skills: { basic: 9, firstAid: true, ironGuard: { "weapon-training": 3, "guard-break": 1 } },
  quests: { firstAid: { status: "completed" }, ironGuardTrial: { status: "completed" } },
  hotbar: {
    page: 1,
    pages: progression.hotbar.pages.map((page, pageNumber) =>
      page.map((entry, position) => {
        if (pageNumber !== 1) return entry;
        if (position === 0) return { type: "skill", id: firstAid.id };
        if (position === 1) return { type: "skill", id: "guard-break" };
        return null;
      }),
    ),
  },
  inventory: {
    ...savedProgress.inventory,
    consumables: {},
    equipment: [
      ...savedProgress.inventory.equipment,
      { id: 3, kindId: ironShieldS1.id, refine: 0, sockets: [oreBeetleCard.id] },
      { id: 4, kindId: thickBackGreatsword.id, refine: 0, sockets: [] },
    ],
  },
  equipped: { ...emptyEquipped, weapon: 2, shield: 3 },
  nextEquipmentId: 5,
};
