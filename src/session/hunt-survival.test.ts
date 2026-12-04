import { expect, test } from "vitest";
import { createCharacter, gainEquipment } from "../domain/character";
import { advanceHunt, createHunt } from "../domain/hunt";
import { grassRatCard, leatherArmor, redPotion } from "../domain/items";
import { grassRat, meadow } from "../domain/meadow";
import { GameSession } from "./game-session";

const noDrop = { next: () => 0.5 };

test("初心者倒下後必須按回到存點，復活保留狩獵進度與剩餘紅藥", () => {
  const session = new GameSession();
  session.dispatch({ type: "depart", groundId: meadow.id });
  const character = session.getSnapshot().character;
  const hunt = createHunt(character, meadow);
  const position = { x: 400, y: 400 };
  const frame = {
    character,
    positions: { player: { x: 356, y: 400 }, monsters: { 0: position } },
    intent: { basicAttack: true, potion: true },
  };
  const first = advanceHunt({ ...hunt, health: 45 }, 0, frame, noDrop);
  expect(first.state.sp).toBe(character.maxSp);
  const second = advanceHunt(first.state, 1294, frame, noDrop);
  session.dispatch({ type: "hunt-events", events: [...first.events, ...second.events] });
  expect(second.state.monsters[0]?.health).toBe(0);

  const threatened = {
    character: session.getSnapshot().character,
    positions: { player: { x: 368, y: 400 }, monsters: { 1: position } },
    intent: {},
  };
  const provoke = { ...threatened, intent: { basicAttack: true } };
  const fatal = advanceHunt({ ...second.state, health: 3, basicCooldownMs: 0 }, 0, provoke, noDrop);
  session.dispatch({ type: "hunt-events", events: fatal.events, remainingSp: 0 });

  session.dispatch({ type: "return-to-town" });
  expect(session.getSnapshot()).toMatchObject({ map: meadow.id, downed: { remainingSp: 0 } });
  session.dispatch({ type: "return-to-save-point" });

  expect(session.getSnapshot()).toMatchObject({
    map: "town",
    downed: null,
    reviveVitals: { health: 25, sp: 1 },
    character: {
      baseExperience: 5,
      jobExperience: 5,
      money: 0,
      inventory: { consumables: { [redPotion.id]: 2 } },
    },
  });

  session.dispatch({ type: "depart", groundId: meadow.id });
  const next = createHunt(
    session.getSnapshot().character,
    meadow,
    session.getSnapshot().reviveVitals,
  );
  expect(next).toMatchObject({ health: 25, sp: 1, potions: 2, potionIntervalRemainingMs: 0 });
  expect(next.monsters[0]).toMatchObject({ kind: { id: grassRat.id }, health: 16 });
});

test.each(["換穿", "插拔卡"])(
  "復活後透過%s改變 HP 上限，城鎮和下次狩獵都使用有效現值",
  (method) => {
    const fresh = gainEquipment(createCharacter(), leatherArmor);
    const session = new GameSession({
      load: () => ({
        status: "loaded",
        character: {
          ...fresh,
          money: 20,
          inventory: { ...fresh.inventory, cards: { [grassRatCard.id]: 1 } },
        },
      }),
      write: () => true,
    });
    const equipmentId = 2;
    const slot = { equipmentId, socketIndex: 0, cardId: grassRatCard.id };
    session.dispatch({ type: "set-equipment", equipmentId, action: "equip" });
    expect(session.confirmTransaction(Symbol(), { type: "insert-card", ...slot })).toEqual({
      type: "inserted-card",
    });
    session.dispatch({ type: "depart", groundId: meadow.id });
    session.dispatch({
      type: "hunt-events",
      events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
      remainingSp: 0,
    });
    session.dispatch({ type: "return-to-save-point" });

    expect(session.getSnapshot()).toMatchObject({
      map: "town",
      character: { maxHealth: 151 },
      reviveVitals: { health: 75, sp: 1 },
    });

    function setBonus(enabled: boolean) {
      if (method === "換穿") {
        session.dispatch({
          type: "set-equipment",
          equipmentId,
          action: enabled ? "equip" : "unequip",
        });
      } else {
        expect(
          session.confirmTransaction(Symbol(), {
            type: enabled ? "insert-card" : "unsocket-card",
            ...slot,
          }),
        ).toEqual({ type: enabled ? "inserted-card" : "unsocketed-card" });
      }
    }

    setBonus(false);
    expect(session.getSnapshot()).toMatchObject({
      map: "town",
      character: { maxHealth: 50 },
      reviveVitals: { health: 50, sp: 1 },
    });
    const { reviveVitals } = session.getSnapshot();

    setBonus(true);
    expect(session.getSnapshot().character.maxHealth).toBe(151);
    expect(session.getSnapshot().reviveVitals).toBe(reviveVitals);

    setBonus(false);
    session.dispatch({ type: "depart", groundId: meadow.id });
    const departure = session.getSnapshot();
    expect(createHunt(departure.character, meadow, departure.reviveVitals)).toMatchObject({
      health: 50,
      sp: 1,
    });
  },
);
