import { expect, test } from "vitest";
import { createCharacter, withCharacterStats } from "../domain/character";
import { advanceHunt, createHunt, type HuntState, ironWallDefense } from "../domain/hunt";
import { meadow } from "../domain/meadow";
import { GameSession } from "./game-session";

function startHunt(next = () => 0) {
  const fresh = createCharacter();
  const character = withCharacterStats({
    ...fresh,
    job: "iron-guard",
    jobLevel: 20,
    skills: {
      basic: 9,
      firstAid: true,
      ironGuard: {
        "weapon-training": 3,
        "guard-training": 3,
        "guard-break": 3,
        "ground-shock": 1,
        "whirlwind-slash": 1,
        "iron-wall": 1,
      },
    },
    quests: { firstAid: { status: "completed" }, ironGuardTrial: { status: "completed" } },
  });
  const session = new GameSession(
    {
      load: () => ({ status: "loaded", character }),
      write: () => true,
    },
    { next },
  );
  session.dispatch({ type: "depart", groundId: meadow.id });
  const hunt = createHunt(character, meadow);
  return { session, character, hunt };
}

test("不可達的地面保留 SP，合法空落點只結算一次並與急救共用後延", () => {
  const { session, hunt } = startHunt();
  const ground = { ...hunt.ground, obstacles: [{ x: 400, y: 200, width: 20, height: 200 }] };
  const state = { ...hunt, ground, sp: 12, health: 10 };
  const positions = { player: { x: 380, y: 250 }, monsters: {} };
  const cast = (x: number) =>
    session.castIronGuardSkill(state, "ground-shock", positions, {
      type: "ground",
      point: { x, y: 250 },
    });

  for (const x of [410, 430, 280]) {
    expect(cast(x)).toEqual({ outcome: { type: "invalid-target" }, state, events: [] });
    expect(cast(x)?.state).toBe(state);
  }
  const accepted = cast(340);
  if (!accepted) throw new Error("應能在獵場施放踏地震擊");
  expect(accepted.state).toMatchObject({ sp: 4, skillDelayRemainingMs: 900 });
  expect(accepted.outcome).toEqual({ type: "cast" });
  expect(session.castFirstAid(accepted.state)?.outcome).toEqual({ type: "skill-delay" });
});

test("破勢擊只能命中指定的存活敵人，觸發一次擊殺且不擲爆擊", () => {
  const { session, hunt } = startHunt();
  const [first, second] = hunt.monsters;
  if (!first || !second) throw new Error("獵場應有兩隻怪物");
  const state = { ...hunt, monsters: [{ ...first, health: 1 }, second] };
  const positions = {
    player: { x: 310, y: 160 },
    monsters: { [first.id]: { x: 374, y: 160 }, [second.id]: { x: 320, y: 160 } },
  };
  const target = { type: "monster", id: first.id } as const;
  const cast = session.castIronGuardSkill(state, "guard-break", positions, target);
  if (!cast) throw new Error("應能在獵場施放破勢擊");

  expect(cast.state.sp).toBe(state.sp - 7);
  expect(cast.state.skillDelayRemainingMs).toBe(600);
  expect(cast.state.monsters.map(({ health }) => health)).toEqual([0, second.health]);
  expect(cast.events.filter(({ type }) => type === "kill")).toMatchObject([{ target: first.id }]);
  expect(cast.events.find((event) => event.type === "hit")).not.toHaveProperty("critical");
  const ready = { ...cast.state, skillDelayRemainingMs: 0 };
  expect(session.castIronGuardSkill(ready, "guard-break", positions, target)).toEqual({
    outcome: { type: "invalid-target" },
    state: ready,
    events: [],
  });
});

test("迴旋斬逐一擲命中，踏地震擊的範圍不穿過障礙", () => {
  const rolls = [0, 0, 0.99];
  const { session, hunt } = startHunt(() => rolls.shift() ?? 0);
  const [first, second, third] = hunt.monsters;
  if (!first || !second || !third) throw new Error("獵場應有三隻怪物");
  const state = {
    ...hunt,
    ground: { ...hunt.ground, obstacles: [{ x: 390, y: 190, width: 10, height: 100 }] },
    monsters: [first, second, third],
  };
  const positions = {
    player: { x: 340, y: 210 },
    monsters: {
      [first.id]: { x: 370, y: 210 },
      [second.id]: { x: 372, y: 215 },
      [third.id]: { x: 403, y: 210 },
    },
  };
  const whirl = session.castIronGuardSkill(state, "whirlwind-slash", positions);
  expect(whirl?.events.filter((event) => "target" in event)).toMatchObject([
    { type: "hit", target: first.id },
    { type: "miss", target: second.id },
  ]);
  expect(whirl?.state.sp).toBe(state.sp - 7);
  const shock = session.castIronGuardSkill(state, "ground-shock", positions, {
    type: "ground",
    point: { x: 380, y: 210 },
  });
  expect(shock?.events.filter((event) => event.type === "hit")).toMatchObject([
    { target: first.id },
    { target: second.id },
  ]);
  expect(shock?.state.monsters[2]?.health).toBe(third.health);
});

test("鐵壁重放刷新五秒硬 DEF，後延中不重扣 SP", () => {
  const { session, character, hunt } = startHunt();
  const state = { ...hunt, monsters: [], sp: 13 };
  const positions = { player: { x: 380, y: 250 }, monsters: {} };
  const first = session.castIronGuardSkill(state, "iron-wall", positions);
  if (!first) throw new Error("應能在獵場施放鐵壁");
  expect(first.state.sp).toBe(7);
  expect(first.state.skillDelayRemainingMs).toBe(700);
  expect(ironWallDefense(first.state)).toBe(3);
  const repeated = session.castIronGuardSkill(first.state, "iron-wall", positions);
  expect(repeated?.outcome.type).toBe("skill-delay");
  expect(repeated?.state).toBe(first.state);

  const frame = { character, positions, intent: {} };
  const after = (hunt: HuntState, ms: number) =>
    advanceHunt(hunt, ms, frame, { next: () => 0 }).state;
  const ready = after(first.state, 700);
  const refreshed = session.castIronGuardSkill(ready, "iron-wall", positions);
  if (!refreshed) throw new Error("鐵壁後延應已結束");
  expect(refreshed.state.sp).toBe(1);
  expect(ironWallDefense(after(refreshed.state, 4999))).toBe(3);
  expect(ironWallDefense(after(refreshed.state, 5000))).toBe(0);
  expect(
    session.castIronGuardSkill({ ...ready, sp: 5 }, "iron-wall", positions)?.outcome.type,
  ).toBe("insufficient-sp");
  expect(
    session.castIronGuardSkill({ ...ready, health: 0 }, "iron-wall", positions)?.outcome.type,
  ).toBe("downed");
});

test("鐵壁期間降低怪物的普攻傷害", () => {
  const { session, character, hunt } = startHunt();
  const [rat] = hunt.monsters;
  if (!rat) throw new Error("獵場應有一隻草鼠");
  const state = {
    ...hunt,
    monsters: [
      { ...rat, provoked: true, kind: { ...rat.kind, attackRange: { min: 50, max: 50 } } },
    ],
  };
  const positions = { player: { x: 380, y: 250 }, monsters: { [rat.id]: { x: 365, y: 250 } } };
  const cast = session.castIronGuardSkill(state, "iron-wall", positions);
  if (!cast) throw new Error("應能在獵場施放鐵壁");
  const expired = advanceHunt(
    cast.state,
    5000,
    { character, positions: { player: positions.player, monsters: {} }, intent: {} },
    { next: () => 0.5 },
  ).state;
  const damages = [state, cast.state, expired].map((hunt) =>
    advanceHunt(hunt, 16, { character, positions, intent: {} }, { next: () => 0.5 }).events.find(
      ({ type }) => type === "player-hurt",
    ),
  );
  expect(damages).toEqual([
    { type: "player-hurt", damage: 43 },
    { type: "player-hurt", damage: 41 },
    { type: "player-hurt", damage: 43 },
  ]);
});
