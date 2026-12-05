import { expect, test } from "vitest";
import { playerBasicAttacker, rollBasicAttack } from "./basic-combat";
import {
  type Character,
  changeEquipment,
  characterAttackIntervalMs,
  characterCombatStats,
  createCharacter,
  equipmentChange,
  experienceRequired,
  gainEquipment,
  gainHuntReward,
  learnBasicSkill,
  levelCurves,
  remainingSkillPoints,
  validateEquipmentLoadout,
} from "./character";
import {
  handAxe,
  ironArmor,
  ironHelm,
  ironShield,
  leatherArmor,
  leatherBoots,
  linenMantle,
  mineBladeS1,
  oldBlade,
  redPotion,
  straightSword,
  thickBackGreatsword,
  woodenHammer,
  woodenShield,
  woodenSpear,
} from "./items";
import { restoreCharacter, saveCharacter } from "./save-format";

test("新角色穿戴舊刀與麻衣，其他六個部位為空", () => {
  expect(createCharacter()).toMatchObject({
    stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    defense: 3,
    inventory: {
      materials: {},
      consumables: { [redPotion.id]: 3 },
      cards: {},
      equipment: [
        { id: 1, kindId: oldBlade.id, refine: 0, sockets: [] },
        { id: 2, kindId: "linen-clothes", refine: 0, sockets: [] },
      ],
    },
    equipped: {
      weapon: 1,
      head: null,
      armor: 2,
      shield: null,
      garment: null,
      shoes: null,
      accessory1: null,
      accessory2: null,
    },
    nextEquipmentId: 3,
  });
});

test("卸下舊刀攻擊回到素質攻擊值，升級按當前穿戴重算 HP 與裝備加成", () => {
  const initial = createCharacter();
  const bare = changeEquipment(initial, 1, "unequip");
  // statusAtk(1,1,1)=1，無裝備
  expect(bare.attack).toBe(1);
  expect(changeEquipment(bare, 1, "equip").attack).toBe(initial.attack);

  const secondLevel = gainHuntReward(initial, { baseExperience: 30, jobExperience: 0 });
  const withArmor = gainEquipment(secondLevel, leatherArmor);
  const wearing = changeEquipment(withArmor, withArmor.nextEquipmentId - 1, "equip");
  expect(wearing).toMatchObject({
    baseLevel: 2,
    attack: initial.attack,
    defense: 4,
    maxHealth: 60,
  });
});

test("重開後接續裝備編號，同款裝備各有一個空洞", () => {
  const first = gainEquipment(createCharacter(), mineBladeS1);
  const restored = restoreCharacter(saveCharacter(first));
  const second = gainEquipment(restored, mineBladeS1);
  expect(second.inventory.equipment.slice(2)).toEqual([
    { id: 3, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
    { id: 4, kindId: mineBladeS1.id, refine: 0, sockets: [null] },
  ]);
  expect(second.nextEquipmentId).toBe(5);
  expect(first.nextEquipmentId).toBe(4);
});

test("發號會超出安全整數時保留角色與背包", () => {
  const canIssueLast = { ...createCharacter(), nextEquipmentId: Number.MAX_SAFE_INTEGER - 1 };
  const final = gainEquipment(canIssueLast, mineBladeS1);
  expect(final.inventory.equipment.at(-1)?.id).toBe(Number.MAX_SAFE_INTEGER - 1);
  expect(final.nextEquipmentId).toBe(Number.MAX_SAFE_INTEGER);
  expect(gainEquipment(final, mineBladeS1)).toBe(final);
});

test("穿戴要求核對實例、部位、職業和 Base", () => {
  const starting = createCharacter();
  const sword = gainEquipment(starting, straightSword);
  const greatsword = gainEquipment(sword, thickBackGreatsword);
  expect(equipmentChange(greatsword, 9, "equip")).toEqual({ reason: "missing-equipment" });
  expect(equipmentChange(greatsword, 3, "equip", "accessory1")).toEqual({
    reason: "wrong-position",
  });
  expect(equipmentChange(greatsword, 3, "equip")).toEqual({ reason: "base-restricted" });
  expect(equipmentChange({ ...greatsword, baseLevel: 5 }, 4, "equip")).toEqual({
    reason: "job-restricted",
  });
  expect(changeEquipment(greatsword, 3, "equip")).toBe(greatsword);
  expect(changeEquipment({ ...greatsword, baseLevel: 2 }, 3, "equip").equipped.weapon).toBe(3);
  expect(
    validateEquipmentLoadout({
      ...greatsword,
      equipped: { ...greatsword.equipped, accessory2: 1 },
    }),
  ).toBe(false);
});

test.each([thickBackGreatsword, woodenSpear, handAxe])(
  "$name 和盾雙向互斥，先卸下原穿戴才可換上",
  (weaponKind) => {
    const starting = { ...createCharacter(), baseLevel: 5, job: "iron-guard" } as const;
    const owned = gainEquipment(gainEquipment(starting, weaponKind), woodenShield);
    const shielded = changeEquipment(owned, 4, "equip");
    expect(equipmentChange(shielded, 3, "equip")).toEqual({ reason: "remove-shield" });
    expect(changeEquipment(shielded, 3, "equip")).toBe(shielded);
    const armed = changeEquipment(changeEquipment(shielded, 4, "unequip"), 3, "equip");
    expect(armed.equipped).toMatchObject({ weapon: 3, shield: null });
    expect(equipmentChange(armed, 4, "equip")).toEqual({ reason: "remove-weapon" });
    expect(changeEquipment(armed, 4, "equip")).toBe(armed);
    expect(validateEquipmentLoadout({ ...armed, equipped: { ...armed.equipped, shield: 4 } })).toBe(
      false,
    );
  },
);

test("鐵衛鈍器可與盾共用，五件防具的加成一起生效", () => {
  const starting = { ...createCharacter(), baseLevel: 16, job: "iron-guard" } as const;
  const equipped = [
    woodenHammer,
    ironHelm,
    ironArmor,
    ironShield,
    linenMantle,
    leatherBoots,
  ].reduce<Character>(
    (character, kind) =>
      changeEquipment(gainEquipment(character, kind), character.nextEquipmentId, "equip"),
    starting,
  );
  expect(equipped.equipped).toEqual({
    weapon: 3,
    head: 4,
    armor: 5,
    shield: 6,
    garment: 7,
    shoes: 8,
    accessory1: null,
    accessory2: null,
  });
  expect(validateEquipmentLoadout(equipped)).toBe(true);
  expect(equipped.maxHealth).toBe(314);
  expect(characterCombatStats(equipped)).toMatchObject({ hardDef: 17, softDef: 2, flee: 23 });
  expect(characterAttackIntervalMs(equipped)).toBe(1290);
  const unshod = changeEquipment(equipped, 8, "unequip");
  expect(characterAttackIntervalMs(unshod)).toBe(1294);
});

test.each([
  [oldBlade, 996, [35, 26, 18]],
  [straightSword, 1096, [33, 44, 33]],
  [thickBackGreatsword, 1194, [43, 43, 57]],
  [woodenSpear, 1394, [43, 43, 57]],
  [handAxe, 1494, [29, 43, 57]],
  [woodenHammer, 1294, [33, 44, 44]],
] as const)("鐵衛的 $name 依武器種類決定普攻間隔和體型傷害", (kind, interval, damage) => {
  const starting = { ...createCharacter(), baseLevel: 5, job: "iron-guard" } as const;
  const equipped = changeEquipment(
    gainEquipment(starting, kind),
    starting.nextEquipmentId,
    "equip",
  );
  expect(characterAttackIntervalMs(equipped)).toBe(interval);
  expect(
    (["small", "medium", "large"] as const).map((size) =>
      rollBasicAttack(
        playerBasicAttacker(equipped),
        {
          actor: "monster",
          flee: 0,
          hardDef: 0,
          softDef: 0,
          luk: 0,
          size,
          element: "neutral",
          elementLevel: 1,
        },
        { next: () => 0 },
      ),
    ),
  ).toEqual(damage.map((damage) => ({ type: "critical", damage })));
});

test("Base 前四級需求低，從第 5 級起每級需求約為前一級的 1.1–1.2 倍", () => {
  const requiredAt = (level: number) => experienceRequired(levelCurves.base, level);
  const firstStep = requiredAt(5);
  for (let level = 1; level <= 4; level += 1) {
    expect(requiredAt(level)).toBeGreaterThan(0);
    expect(requiredAt(level)).toBeLessThanOrEqual(firstStep / 3);
  }
  for (let level = 6; level < 50; level += 1) {
    const ratio = requiredAt(level) / requiredAt(level - 1);
    expect(ratio).toBeGreaterThanOrEqual(1.1);
    expect(ratio).toBeLessThanOrEqual(1.2);
  }
});

test("技能點由 Job 等級與已學基本技能推導", () => {
  const { skills } = createCharacter();
  expect(remainingSkillPoints(1, skills)).toBe(0);
  expect(remainingSkillPoints(4, { ...skills, basic: 1 })).toBe(2);
  expect(remainingSkillPoints(10, { ...skills, basic: 9 })).toBe(0);
});

test("基本技能以 9 級為上限，且每級需要一點 Job 升級所得點數", () => {
  const beginner = createCharacter();
  expect(learnBasicSkill(beginner, 1)).toBe(beginner);

  const jobTen = gainHuntReward(beginner, { baseExperience: 0, jobExperience: 4000 });
  let current = jobTen;
  for (let level = 1; level <= 9; level += 1) current = learnBasicSkill(current, level);
  expect(current.skills.basic).toBe(9);
  expect(learnBasicSkill(current, 10)).toBe(current);
});
