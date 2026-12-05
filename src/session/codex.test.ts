import { expect, test } from "vitest";
import {
  changeEquipment,
  createCharacter,
  gainEquipment,
  gainHuntReward,
} from "../domain/character";
import { grassRatCard, leatherArmorS1, tideBlade, tidePriestCard } from "../domain/items";
import { createCharacterSave } from "../storage/character-save";
import { GameSession } from "./game-session";
import { townDetails } from "./town-details";

test("圖鑑分開標示初始、商店與掉落裝備", () => {
  const { items } = townDetails(createCharacter()).codex;
  const item = (id: string) => items.find(({ key }) => key === `equipment:${id}`);

  expect(item("linen-clothes")).toMatchObject({ starting: true, owned: true, soldInShop: false });
  expect(item("short-blade")).toMatchObject({ starting: false, soldInShop: true, drops: [] });
  expect(item("mine-blade")).toMatchObject({ soldInShop: true, drops: [] });
  expect(item("mine-blade-s1")).toMatchObject({
    soldInShop: false,
    drops: [{ monsterId: "mine-beetle", chance: 0.015 }],
  });
  expect(item("leather-armor")).toMatchObject({ soldInShop: true, drops: [] });
  expect(item("leather-armor-s1")).toMatchObject({
    soldInShop: false,
    drops: [
      { monsterId: "cave-bat", chance: 0.015 },
      { monsterId: "tide-guard", chance: 0.02 },
    ],
  });
  expect(item("iron-shield")).toMatchObject({ soldInShop: true, drops: [] });
  expect(item("iron-shield-s1")).toMatchObject({
    soldInShop: false,
    drops: [{ monsterId: "mine-beetle", chance: 0.01 }],
  });
});

test("城鎮圖鑑從獵場與物品定義產生雙向來源，開局可看未取得的物品", () => {
  const session = new GameSession(
    createCharacterSave(() => ({
      getItem: () => null,
      setItem: () => {},
    })),
  );
  const { codex } = townDetails(session.getSnapshot().character);
  const rat = codex.monsters.find(({ name }) => name === "草鼠");
  const bat = codex.monsters.find(({ name }) => name === "穴蝠");
  expect(rat).toEqual({
    id: "grass-rat",
    name: "草鼠",
    level: 3,
    element: "neutral",
    elementLevel: 1,
    size: "small",
    temperament: "passive",
    attackTypes: ["melee"],
    grounds: [{ id: "windmill-meadow", name: "風車草原", recommendedLevel: 1 }],
    drops: [
      { key: "material:rat-tail", name: "鼠尾", chance: 0.6 },
      { key: "card:grass-rat-card", name: "草鼠卡", chance: 0.0013 },
    ],
  });
  expect(bat).toMatchObject({
    temperament: "aggressive",
    attackTypes: ["melee"],
    grounds: [
      {
        name: "廢棄礦坑",
        recommendedLevel: session.huntingGroundPreviews.find(({ name }) => name === "廢棄礦坑")
          ?.recommendedLevel,
      },
    ],
  });
  expect(codex.items.find(({ name }) => name === "草鼠卡")).toMatchObject({
    category: "card",
    owned: false,
    drops: [
      {
        monsterId: "grass-rat",
        monsterName: "草鼠",
        groundName: "風車草原",
        chance: 0.0013,
      },
    ],
  });
  expect(codex.items.find(({ name }) => name === "礦石")).toMatchObject({
    category: "material",
    owned: false,
    drops: expect.arrayContaining([
      { monsterId: "mine-beetle", monsterName: "礦甲蟲", groundName: "廢棄礦坑", chance: 0.65 },
      { monsterId: "cave-bat", monsterName: "穴蝠", groundName: "廢棄礦坑", chance: 0.55 },
    ]),
  });
  expect(codex.items.find(({ name }) => name === "舊刀")).toMatchObject({
    category: "equipment",
    starting: true,
    owned: true,
    drops: [],
  });
  expect(codex.items.find(({ name }) => name === "紅藥")).toMatchObject({
    category: "consumable",
    soldInShop: true,
    starting: true,
    owned: true,
    drops: [
      { monsterId: "temple-priest", monsterName: "祭司", groundName: "沉沒神殿", chance: 0.15 },
    ],
  });
});

test("城鎮圖鑑即時辨認持有的未插卡片、穿戴裝備和背包裝備內的卡片", () => {
  const stored = new Map<string, string>();
  const saves = createCharacterSave(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => void stored.set(key, value),
  }));
  const novice = gainHuntReward(createCharacter(), { baseExperience: 30, jobExperience: 0 });
  const fresh = gainEquipment(gainEquipment(novice, tideBlade), leatherArmorS1);
  const sword = fresh.inventory.equipment.find(({ kindId }) => kindId === tideBlade.id);
  const armor = fresh.inventory.equipment.find(({ kindId }) => kindId === leatherArmorS1.id);
  if (!sword || !armor) throw new Error("缺背包測試裝備");
  saves.write({
    ...changeEquipment(fresh, sword.id, "equip"),
    inventory: {
      ...fresh.inventory,
      cards: { [grassRatCard.id]: 1, [tidePriestCard.id]: 1 },
    },
  });
  const session = new GameSession(saves);
  const owned = () =>
    new Set(
      townDetails(session.getSnapshot().character)
        .codex.items.filter(({ owned }) => owned)
        .map(({ name }) => name),
    );
  expect(owned()).toEqual(
    new Set(["草鼠卡", "潮祭卡", "舊刀", "麻衣", "潮紋刀", "皮甲［1］", "紅藥"]),
  );

  expect(
    session.confirmTransaction(Symbol(), {
      type: "insert-card",
      equipmentId: armor.id,
      socketIndex: 0,
      cardId: grassRatCard.id,
    }),
  ).toEqual({ type: "inserted-card" });
  expect(
    session.confirmTransaction(Symbol(), {
      type: "insert-card",
      equipmentId: sword.id,
      socketIndex: 0,
      cardId: tidePriestCard.id,
    }),
  ).toEqual({ type: "inserted-card" });
  expect(session.getSnapshot().character.inventory.cards).toEqual({});
  expect(owned()).toEqual(
    new Set(["草鼠卡", "潮祭卡", "舊刀", "麻衣", "潮紋刀", "皮甲［1］", "紅藥"]),
  );
});

test("神殿定義在城鎮圖鑑自動提供潮衛與潮紋刀的雙向來源", () => {
  const { codex } = townDetails(createCharacter());
  expect(codex.monsters.find(({ name }) => name === "潮衛")).toMatchObject({
    id: "tide-guard",
    temperament: "aggressive",
    attackTypes: ["melee"],
    grounds: [{ name: "沉沒神殿", recommendedLevel: 5 }],
    drops: expect.arrayContaining([{ key: "equipment:tide-blade", name: "潮紋刀", chance: 0.01 }]),
  });
  expect(codex.items.find(({ name }) => name === "潮紋刀")).toMatchObject({
    owned: false,
    drops: expect.arrayContaining([
      { monsterId: "tide-guard", monsterName: "潮衛", groundName: "沉沒神殿", chance: 0.01 },
    ]),
  });
});

test("圖鑑在開局提供每張卡片的效果和適用情境", () => {
  const { codex } = townDetails(createCharacter());
  expect(codex.items.filter(({ category }) => category === "card")).toMatchObject([
    {
      name: "草鼠卡",
      card: {
        effectLabel: "VIT +1、HP 上限 +100",
        scenario: "提高生存能力",
      },
    },
    {
      name: "甲蟲卡",
      card: {
        effectLabel: "受到中型怪物的傷害 −15%",
        scenario: "面對中型怪物時",
      },
    },
    {
      name: "潮祭卡",
      card: {
        effectLabel: "對火屬性怪物的傷害 +20%",
        scenario: "攻擊火屬性怪物時",
      },
    },
  ]);
});

test("圖鑑標示刺蜂突進與礦甲蟲衝撞為近戰，列出守門者的兩種傷害", () => {
  const { codex } = townDetails(createCharacter());
  const attacks = (name: string) =>
    codex.monsters.find((monster) => monster.name === name)?.attackTypes;
  expect(attacks("刺蜂")).toEqual(["melee"]);
  expect(attacks("礦甲蟲")).toEqual(["melee"]);
  expect(attacks("守門者")).toEqual(["non-melee", "melee"]);
});
