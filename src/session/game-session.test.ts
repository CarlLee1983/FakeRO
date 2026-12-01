import { expect, test } from "vitest";
import { GameSession } from "./game-session";

test("角色從城鎮出發與回城後保有起始狀態", () => {
  const session = new GameSession();
  const observedMaps: string[] = [];
  const unsubscribe = session.subscribe(() => observedMaps.push(session.getSnapshot().map));

  expect(session.getSnapshot().map).toBe("town");
  session.dispatch({ type: "depart" });
  session.dispatch({ type: "return-to-town" });
  unsubscribe();

  expect(observedMaps).toEqual(["meadow", "town"]);
  expect(session.getSnapshot()).toEqual({
    map: "town",
    character: {
      baseLevel: 1,
      baseExperience: 0,
      jobLevel: 1,
      jobExperience: 0,
      maxHealth: 100,
      attack: 10,
      defense: 2,
      money: 0,
      potions: 3,
    },
  });
});
