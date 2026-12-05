import { expect, test, vi } from "vitest";
import { createCharacter, gainEquipment } from "../domain/character";
import type { EquipmentDefinition } from "../domain/items";
import type { Id } from "../domain/meadow";
import { saveCharacter } from "../domain/save-format";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";

const accessory = vi.hoisted(
  () =>
    ({
      id: "test-accessory" as Id<"equipment">,
      name: "測試飾品",
      slot: "accessory",
      attack: 0,
      defense: 1,
      socketCount: 0,
      requiredBaseLevel: 1,
      allowedJobs: ["novice"],
      purchasePrice: 1,
      weight: 1,
    }) satisfies EquipmentDefinition,
);

vi.mock("../domain/items", async (importOriginal) => {
  const items = await importOriginal<typeof import("../domain/items")>();
  return { ...items, equipmentCatalog: [...items.equipmentCatalog, accessory] };
});

test("兩格飾品各穿戴不同實例並保存，重複引用同一件時拒絕穿戴與載入", () => {
  const stored = new Map<string, string>();
  const saves = createCharacterSave(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => {
      stored.set(key, value);
    },
  }));
  const initial = createCharacter();
  const first = initial.nextEquipmentId;
  const withFirst = gainEquipment(initial, accessory);
  const second = withFirst.nextEquipmentId;
  expect(saves.write(gainEquipment(withFirst, accessory))).toBe(true);

  const session = new GameSession(saves);
  session.dispatch({ type: "set-equipment", equipmentId: first, action: "equip" });
  session.dispatch({ type: "set-equipment", equipmentId: second, action: "equip" });
  const equipped = session.getSnapshot().character;
  expect(equipped.equipped).toMatchObject({ accessory1: first, accessory2: second });
  expect(equipped.defense).toBe(initial.defense + 2);

  session.dispatch({
    type: "set-equipment",
    equipmentId: first,
    action: "equip",
    position: "accessory2",
  });
  expect(session.getSnapshot().character).toBe(equipped);
  expect(saves.load()).toEqual({ status: "loaded", character: equipped });

  const validSave = saveCharacter(equipped);
  stored.set("fakero:save-backup", JSON.stringify(validSave));
  stored.set(
    "fakero:save",
    JSON.stringify({ ...validSave, equipped: { ...validSave.equipped, accessory2: first } }),
  );
  expect(saves.load()).toEqual({ status: "recovery", backup: equipped });
});
