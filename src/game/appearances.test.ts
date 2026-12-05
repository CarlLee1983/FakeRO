import { expect, test } from "vitest";
import { changeEquipment, createCharacter, gainEquipment } from "../domain/character";
import {
  handAxe,
  ironHelm,
  ironShieldS1,
  leatherCap,
  mineBladeS1,
  straightSword,
  thickBackGreatsword,
  woodenHammer,
  woodenShield,
  woodenSpear,
} from "../domain/items";
import { huntAppearances } from "./appearances";

test.each([
  [straightSword, "one-hand-sword"],
  [mineBladeS1, "one-hand-sword"],
  [thickBackGreatsword, "two-hand-sword"],
  [woodenSpear, "spear"],
  [handAxe, "axe"],
  [woodenHammer, "mace"],
] as const)("武器 $name 選到 %s 外觀", (kind, appearance) => {
  const character = { ...createCharacter(), baseLevel: 16, job: "iron-guard" } as const;
  expect(huntAppearances(character).weapon).toBe("dagger");
  const equipped = changeEquipment(
    gainEquipment(character, kind),
    character.nextEquipmentId,
    "equip",
  );
  expect(huntAppearances(equipped).weapon).toBe(appearance);
});

test.each([
  [leatherCap, woodenShield, "leather-cap", "wooden-shield"],
  [ironHelm, ironShieldS1, "iron-helm", "iron-shield"],
] as const)("頭和盾各自選到穿戴中的外觀", (headKind, shieldKind, head, shield) => {
  const character = { ...createCharacter(), baseLevel: 16 };
  const withHead = changeEquipment(
    gainEquipment(character, headKind),
    character.nextEquipmentId,
    "equip",
  );
  const equipped = changeEquipment(
    gainEquipment(withHead, shieldKind),
    withHead.nextEquipmentId,
    "equip",
  );
  expect(huntAppearances(equipped)).toEqual({ weapon: "dagger", head, shield });
  expect(huntAppearances(equipped, "none")).toEqual({});
  expect(huntAppearances(equipped, shield)).toEqual({ shield });
});
