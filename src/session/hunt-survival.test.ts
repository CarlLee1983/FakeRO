import { expect, test } from "vitest";
import { advanceHunt, createHunt } from "../domain/hunt";
import { redPotion } from "../domain/items";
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
    intent: { basicAttack: true, potion: true, spinAttack: true },
  };
  const first = advanceHunt({ ...hunt, health: 45 }, 0, frame, noDrop);
  expect(first.state.energy).toBe(22);
  const second = advanceHunt(first.state, 550, frame, noDrop);
  session.dispatch({ type: "hunt-events", events: [...first.events, ...second.events] });
  expect(second.state.monsters[0]?.health).toBe(0);

  const threatened = {
    character: session.getSnapshot().character,
    positions: { player: { x: 368, y: 400 }, monsters: { 1: position } },
    intent: {},
  };
  const provoke = { ...threatened, intent: { basicAttack: true } };
  const warning = advanceHunt(
    { ...second.state, health: 3, basicCooldownMs: 0 },
    0,
    provoke,
    noDrop,
  );
  const fatal = advanceHunt(warning.state, 500, threatened, noDrop);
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
  expect(next).toMatchObject({ health: 25, energy: 1, potions: 2, potionIntervalRemainingMs: 0 });
  expect(next.monsters[0]).toMatchObject({ kind: { id: grassRat.id }, health: 16 });
});
