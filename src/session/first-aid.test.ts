import { expect, test } from "vitest";
import { createCharacter, withCharacterStats } from "../domain/character";
import type { JobId } from "../domain/character-progression";
import { advanceHunt, createHunt } from "../domain/hunt";
import { meadow } from "../domain/meadow";
import { GameSession } from "./game-session";

function startHunt({ job = "novice", learned = true }: { job?: JobId; learned?: boolean } = {}) {
  const fresh = createCharacter();
  const character = withCharacterStats({
    ...fresh,
    job,
    skills: { ...fresh.skills, firstAid: learned },
    quests: { ...fresh.quests, firstAid: { status: learned ? "completed" : "not-started" } },
  });
  const session = new GameSession({
    load: () => ({ status: "loaded", character }),
    write: () => true,
  });
  session.dispatch({ type: "depart", groundId: meadow.id });
  return { session, character, hunt: createHunt(character, meadow) };
}

test("在獵場施放急救立即回復 10 HP 並消耗 3 SP", () => {
  const { session, hunt } = startHunt();
  const damaged = { ...hunt, health: 20, sp: 7 };

  expect(session.castFirstAid(damaged)).toMatchObject({
    outcome: { type: "healed", recovered: 10 },
    state: { health: 30, sp: 4, potions: damaged.potions },
  });
  expect(damaged).toMatchObject({ health: 20, sp: 7 });
});

test("鐵衛也能施放急救，且回復量以缺少的 HP 為限", () => {
  const { session, character, hunt } = startHunt({ job: "iron-guard" });

  expect(session.castFirstAid({ ...hunt, health: character.maxHealth - 2, sp: 3 })).toMatchObject({
    outcome: { type: "healed", recovered: 2 },
    state: { health: character.maxHealth, sp: 0 },
  });
});

test.each([
  { name: "未習得", learned: false, health: 10, sp: 7, reason: "locked" },
  { name: "倒下", learned: true, health: 0, sp: 7, reason: "downed" },
  { name: "SP 不足", learned: true, health: 10, sp: 2, reason: "insufficient-sp" },
  { name: "滿血", learned: true, health: undefined, sp: 7, reason: "full-health" },
])("$name 時急救失敗且資源保持原狀", ({ learned, health, sp, reason }) => {
  const { session, hunt } = startHunt({ learned });
  const state = { ...hunt, health: health ?? hunt.health, sp };

  const rejected = session.castFirstAid(state);
  expect(rejected?.outcome).toEqual({ type: reason });
  expect(rejected?.state).toBe(state);
});

test("急救後延滿一秒才可再施放，下一次出獵不承接後延", () => {
  const { session, character, hunt } = startHunt();
  const first = session.castFirstAid({ ...hunt, health: 10, sp: 7 });
  if (!first) throw new Error("應能在獵場施放急救");
  const frame = { character, positions: { player: meadow.entrance, monsters: {} }, intent: {} };
  const rng = { next: () => 0.5 };

  const almostReady = advanceHunt(first.state, 999, frame, rng).state;
  const rejected = session.castFirstAid(almostReady);
  expect(rejected?.outcome).toEqual({ type: "skill-delay" });
  expect(rejected?.state).toBe(almostReady);

  const ready = advanceHunt(almostReady, 1, frame, rng).state;
  expect(session.castFirstAid(ready)).toMatchObject({
    outcome: { type: "healed", recovered: 10 },
    state: { health: 30, sp: 1 },
  });

  session.dispatch({ type: "return-to-town" });
  expect(session.castFirstAid(almostReady)).toBeUndefined();
  session.dispatch({ type: "depart", groundId: meadow.id });
  const nextHunt = createHunt(session.getSnapshot().character, meadow, { health: 20, sp: 5 });
  expect(session.castFirstAid(nextHunt)).toMatchObject({ outcome: { type: "healed" } });
});
