import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { leatherArmorS1, mineBladeS1, oreBeetleCard, ratTail } from "../domain/items";
import { grassRat, meadow } from "../domain/meadow";
import { GameSession } from "./game-session";
import { townDetails } from "./town-details";

test("角色從城鎮出發與回城後保有起始狀態", () => {
  const session = new GameSession();
  const observedMaps: string[] = [];
  const unsubscribe = session.subscribe(() => observedMaps.push(session.getSnapshot().map));

  expect(session.getSnapshot().map).toBe("town");
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({ type: "return-to-town" });
  unsubscribe();

  expect(observedMaps).toEqual([meadow.id, "town"]);
  expect(session.getSnapshot()).toEqual({
    map: "town",
    downed: null,
    reviveVitals: null,
    saveFailed: false,
    pickupNotices: [],
    questProgressNotices: [],
    trial: null,
    trialOutcome: null,
    unsavedPlay: false,
    loadProblem: null,
    character: createCharacter(),
  });
});

test("狩獵六隻草鼠後升到 Base 2 並保留進度回城", () => {
  const session = new GameSession();
  session.dispatch({ type: "depart", groundId: meadow.id });
  for (let target = 0; target < 6; target += 1) {
    session.dispatch({
      type: "hunt-events",
      events: [
        {
          type: "kill",
          drops: [],
          target,
          kind: grassRat.id,
          position: { x: 0, y: 0 },
          reward: grassRat.reward,
        },
      ],
    });
  }
  session.dispatch({ type: "return-to-town" });

  expect(session.getSnapshot().character).toMatchObject({
    baseLevel: 2,
    baseExperience: 0,
    jobLevel: 2,
    jobExperience: 16,
    maxHealth: 60,
    attack: 35,
    defense: 3,
    money: 0,
  });
});

test("狩獵中可卸下並穿回麻衣，倒下後保留穿戴", () => {
  const session = new GameSession();
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({ type: "set-equipment", equipmentId: 2, action: "unequip" });
  expect(session.getSnapshot().character).toMatchObject({ defense: 1, equipped: { armor: null } });

  session.dispatch({ type: "set-equipment", equipmentId: 2, action: "equip" });
  expect(session.getSnapshot().character).toMatchObject({ defense: 3, equipped: { armor: 2 } });
  session.dispatch({
    type: "hunt-events",
    events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
  });
  session.dispatch({ type: "set-equipment", equipmentId: 2, action: "unequip" });
  expect(session.getSnapshot().character.equipped.armor).toBe(2);
});

test("Base 和 Job 按當前等級計算門檻，單次獎勵可連升並保留溢出的經驗", () => {
  const session = new GameSession();
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "kill",
        drops: [],
        target: 0,
        kind: grassRat.id,
        position: { x: 0, y: 0 },
        reward: { baseExperience: 95, jobExperience: 64 },
      },
    ],
  });

  expect(session.getSnapshot().character).toMatchObject({
    baseLevel: 3,
    baseExperience: 5,
    jobLevel: 3,
    jobExperience: 4,
    maxHealth: 70,
    attack: 35,
  });
});

test("Base 50 和 Job 10 達到 MAX 後擊殺不增加金錢，經驗保持為零", () => {
  const session = new GameSession();
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "kill",
        drops: [],
        target: 0,
        kind: grassRat.id,
        position: { x: 0, y: 0 },
        reward: { baseExperience: 2_000_000, jobExperience: 4000 },
      },
    ],
  });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "kill",
        drops: [],
        target: 1,
        kind: grassRat.id,
        position: { x: 0, y: 0 },
        reward: grassRat.reward,
      },
    ],
  });

  const character = session.getSnapshot().character;
  expect(character).toMatchObject({
    baseLevel: 50,
    baseExperience: 0,
    jobLevel: 10,
    jobExperience: 0,
    maxHealth: 545,
    attack: 35,
    money: 0,
  });
  expect(townDetails(character).base.required).toBe(0);
  expect(townDetails(character).job.required).toBe(0);
});

test("掉落的素材要等拾取才入帳，同種素材累加並保留回城", () => {
  const session = new GameSession();
  const position = { x: 440, y: 365 };
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "kill",
        target: 0,
        kind: grassRat.id,
        position,
        reward: grassRat.reward,
        drops: [{ category: "material", ...ratTail }],
      },
    ],
  });
  expect(session.getSnapshot().character.inventory.materials).toEqual({});

  const drop = { item: { category: "material", ...ratTail }, position } as const;
  session.dispatch({ type: "hunt-events", events: [{ type: "pickup", drop }] });
  session.dispatch({
    type: "hunt-events",
    events: [
      { type: "pickup", drop },
      { type: "pickup", drop: { ...drop } },
    ],
  });
  session.dispatch({ type: "return-to-town" });

  expect(session.getSnapshot().character.inventory.materials).toEqual({ "rat-tail": 2 });
});

test("較早畫面的拾取確認不會清掉後續步驟尚未顯示的通知", () => {
  const session = new GameSession();
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "pickup",
        drop: { item: { category: "card", ...oreBeetleCard }, position: { x: 862, y: 875 } },
      },
    ],
  });
  const firstPaint = session.getSnapshot().pickupNotices;
  session.dispatch({
    type: "hunt-events",
    events: [
      {
        type: "pickup",
        drop: { item: { category: "equipment", ...mineBladeS1 }, position: { x: 870, y: 850 } },
      },
    ],
  });

  session.acknowledgePickupNotices(firstPaint);
  const current = session.getSnapshot();
  expect(current.pickupNotices).toEqual([
    { type: "rare", name: oreBeetleCard.name },
    { type: "rare", name: mineBladeS1.name },
  ]);
  expect(current.character.inventory.cards[oreBeetleCard.id]).toBe(1);
  expect(current.character.inventory.equipment).toContainEqual({
    id: 3,
    kindId: mineBladeS1.id,
    refine: 0,
    sockets: [null],
  });
  session.acknowledgePickupNotices(current.pickupNotices);
  expect(session.getSnapshot().pickupNotices).toEqual([]);
  expect(session.getSnapshot().character).toBe(current.character);
});

test("Base 1 角色可以從城鎮預覽沉沒神殿並出發", () => {
  const session = new GameSession();
  const preview = session.huntingGroundPreviews.find(({ name }) => name === "沉沒神殿");
  expect(preview).toMatchObject({
    id: "sunken-temple",
    recommendedLevel: 5,
    monsters: expect.arrayContaining(["潮衛"]),
    drops: expect.arrayContaining([leatherArmorS1.name, "潮紋刀"]),
  });
  if (!preview) throw new Error("城鎮缺少沉沒神殿的預覽");

  expect(session.getSnapshot().character.baseLevel).toBe(1);
  session.dispatch({ type: "depart", groundId: preview.id });
  expect(session.getSnapshot().map).toBe("sunken-temple");
  session.dispatch({ type: "return-to-town" });
  expect(session.getSnapshot().map).toBe("town");
});
