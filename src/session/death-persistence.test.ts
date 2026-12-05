import { expect, test } from "vitest";
import { createCharacter, withCharacterStats } from "../domain/character";
import { meadow } from "../domain/meadow";
import { createCharacterSave } from "../storage/character-save";
import { GameSession, type SessionCommand } from "./game-session";

const death: SessionCommand = {
  type: "hunt-events",
  events: [{ type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } }],
  remainingSp: 0,
};

test("鐵衛倒下時立即保存經驗損失，重整後仍須在存點復活且只扣一次", () => {
  const starter = createCharacter();
  const character = withCharacterStats({
    ...starter,
    job: "iron-guard",
    skills: { ...starter.skills, basic: 9 },
    quests: { ...starter.quests, ironGuardTrial: { status: "completed" } },
    baseLevel: 4,
    baseExperience: 90,
    jobLevel: 5,
    jobExperience: 2,
    money: 71,
  });
  const values = new Map<string, string>();
  const saves = createCharacterSave(() => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }));
  expect(saves.write(character)).toBe(true);

  const session = new GameSession(saves);
  session.dispatch({ type: "depart", groundId: meadow.id });
  session.dispatch(death);
  session.dispatch(death);
  session.dispatch({ type: "return-to-town" });
  expect(session.getSnapshot()).toMatchObject({
    map: meadow.id,
    downed: { remainingSp: 0, experienceLoss: { base: 36, job: 2 } },
  });

  const reloaded = new GameSession(saves);
  reloaded.dispatch({ type: "depart", groundId: meadow.id });
  reloaded.dispatch(death);
  expect(reloaded.getSnapshot()).toMatchObject({
    map: "town",
    downed: { remainingSp: 0, experienceLoss: { base: 36, job: 2 } },
    reviveVitals: null,
    character: {
      job: "iron-guard",
      baseLevel: 4,
      baseExperience: 54,
      jobLevel: 5,
      jobExperience: 0,
      money: 71,
      inventory: character.inventory,
      equipped: character.equipped,
    },
  });

  reloaded.dispatch({ type: "return-to-save-point" });
  reloaded.dispatch({ type: "return-to-save-point" });
  expect(reloaded.getSnapshot()).toMatchObject({
    map: "town",
    downed: null,
    reviveVitals: { health: 1, sp: 1 },
  });
  expect(new GameSession(saves).getSnapshot()).toMatchObject({
    map: "town",
    downed: null,
    character: { baseExperience: 54, jobExperience: 0 },
  });
});
