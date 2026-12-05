import {
  type CharacterProgression,
  type HotbarEntry,
  hotbarPageCount,
  hotbarSlotsPerPage,
} from "./character-progression";
import { redPotion } from "./items";

export interface HotbarSlot {
  readonly page: number;
  readonly index: number;
}

export type HotbarChange =
  | { readonly type: "flip" }
  | { readonly type: "put"; readonly at: HotbarSlot; readonly entry: HotbarEntry }
  | { readonly type: "move"; readonly from: HotbarSlot; readonly at: HotbarSlot };

function isValidSlot({ page, index }: HotbarSlot): boolean {
  return (
    Number.isInteger(page) &&
    page >= 0 &&
    page < hotbarPageCount &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < hotbarSlotsPerPage
  );
}

export function changeHotbar(
  { hotbar, skills }: CharacterProgression,
  change: HotbarChange,
): CharacterProgression["hotbar"] {
  if (change.type === "flip") {
    return { ...hotbar, page: (hotbar.page + 1) % hotbarPageCount };
  }
  if (!isValidSlot(change.at)) return hotbar;
  const { page, index } = change.at;
  const current = hotbar.pages[page]?.[index];
  let entry: HotbarEntry;
  if (change.type === "put") {
    entry = change.entry;
    if (entry?.type === "consumable" && entry.id !== redPotion.id) return hotbar;
    if (entry?.type === "skill") {
      const learned =
        entry.id === "first-aid" ? skills.firstAid : (skills.ironGuard[entry.id] ?? 0) > 0;
      if (!learned) return hotbar;
    }
    if (entry?.type === current?.type && entry?.id === current?.id) return hotbar;
  } else {
    const { from } = change;
    if (!isValidSlot(from) || (from.page === page && from.index === index)) return hotbar;
    entry = hotbar.pages[from.page]?.[from.index] ?? null;
    if (!entry) return hotbar;
  }

  const pages = hotbar.pages.map((slots, pageIndex) =>
    slots.map((slot, slotIndex) => {
      if (pageIndex === page && slotIndex === index) return entry;
      if (
        change.type === "move" &&
        pageIndex === change.from.page &&
        slotIndex === change.from.index
      ) {
        return null;
      }
      return slot;
    }),
  );
  return { ...hotbar, pages };
}
