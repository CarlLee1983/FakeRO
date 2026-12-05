import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt, type HuntFrame, type HuntState } from "./hunt";
import { meadow } from "./meadow";

const noDrop = { next: () => 0.5 };
const novice = createCharacter();
const character = { ...novice, jobLevel: 4, skills: { ...novice.skills, basic: 3 } };
const quiet: HuntFrame = {
  character,
  positions: { player: { x: 200, y: 600 }, monsters: {} },
  intent: {},
};

function step(state: HuntState, dtMs = 0, frame = quiet) {
  return advanceHunt(state, dtMs, frame, noDrop);
}

function provokeRat(hunt: HuntState): HuntState {
  return {
    ...hunt,
    monsters: hunt.monsters.map((monster) =>
      monster.id === 0 ? { ...monster, provoked: true } : monster,
    ),
  };
}

test("站著每 6 秒、坐下每 3 秒回復生命，能補多次且不超過上限", () => {
  const wounded = { ...createHunt(character, meadow), health: 45 };
  const standing = step(wounded, 5999);
  expect(standing.state.health).toBe(45);
  expect(step(standing.state, 1).state.health).toBe(46);

  const seated = step(standing.state, 0, { ...quiet, intent: { toggleSitting: true } });
  expect(seated.state.sitting).toBe(true);
  const waiting = step(seated.state, 2999);
  expect(waiting.state.health).toBe(45);
  const healed = step(waiting.state, 3003);
  expect(healed.state.health).toBe(47);
  expect(step(healed.state, 9000).state.health).toBe(50);
});

const toggle = { ...quiet, intent: { toggleSitting: true } };

test("基本技能未滿 3 級時，坐下意圖不改變站姿", () => {
  for (const locked of [
    createCharacter(),
    { ...character, jobLevel: 3, skills: { ...novice.skills, basic: 2 } },
  ]) {
    const { state } = step(createHunt(locked, meadow), 0, { ...toggle, character: locked });
    expect(state.sitting).toBe(false);
  }
});

test.each([
  { maxHealth: 415, health: 398, recovered: 403 },
  { maxHealth: 30, health: 27, recovered: 30 },
])("自然回復依 VIT 與生命上限 $maxHealth 計算", ({ maxHealth, health, recovered }) => {
  const frame = {
    ...quiet,
    character: { ...character, maxHealth, stats: { ...character.stats, vit: 19 } },
  };
  expect(step({ ...createHunt(frame.character, meadow), health }, 6000, frame).state.health).toBe(
    recovered,
  );
});

test.each([{ movement: { x: 1, y: 0 } }, { basicAttack: true }])(
  "坐下時的意圖 %j 會起身，並留到下一幀才移動或攻擊",
  (intent) => {
    const seated = step(createHunt(character, meadow), 0, toggle).state;
    const frame = { ...quiet, intent };
    const woke = step(seated, 16, frame);
    expect(woke.state.sitting).toBe(false);
    expect(woke.movement).toEqual({ x: 0, y: 0 });
    expect(woke.events).toEqual([]);
    const next = step(woke.state, 16, frame);
    if ("movement" in intent) expect(next.movement).toEqual(intent.movement);
    if ("basicAttack" in intent)
      expect(next.events).toContainEqual({ type: "swing", facing: { x: 1, y: 0 } });
  },
);

test("坐下喝紅藥可補血，同時起身；滿血嘗試喝藥也會起身", () => {
  // maxHealth=50; healing=40; health: 5 → min(50,45)=45
  const frame = { ...quiet, intent: { potion: true } };
  const seated = step({ ...createHunt(character, meadow), health: 5 }, 0, toggle).state;
  const drank = step(seated, 0, frame);
  expect(drank.state).toMatchObject({ sitting: false, health: 45, potions: 2 });
  expect(drank.events).toEqual([{ type: "potion-used" }]);

  const full = step(createHunt(character, meadow), 0, toggle).state;
  const tried = step(full, 0, frame);
  expect(tried.state).toMatchObject({ sitting: false, health: 50, potions: 3 });
  expect(tried.events).toEqual([]);
});

test("坐下受傷會起身，致死時即使坐滿 3 秒也不回血", () => {
  // The deterministic bite deals 2 damage.
  const encounter = {
    ...quiet,
    positions: { player: { x: 515, y: 250 }, monsters: { 0: { x: 480, y: 250 } } },
  };
  const wounded = { ...createHunt(character, meadow), health: 5 };
  const provoked = provokeRat(wounded);
  const seated = step(provoked, 0, toggle).state;
  expect(seated.sitting).toBe(true);

  const hurt = step(seated, 500, encounter);
  expect(hurt.state).toMatchObject({ health: 3, sitting: false });
  expect(hurt.events).toContainEqual({ type: "player-hurt", damage: 2 });

  const fatal = step({ ...seated, health: 2 }, 3000, encounter);
  expect(fatal.state).toMatchObject({ health: 0, sitting: false });
  expect(fatal.events.map(({ type }) => type)).toContain("player-death");
  expect(step(fatal.state, 60_000).state.health).toBe(0);
});

test("起身後重新計算站立回復時間，持續移動時不會坐下", () => {
  const wounded = { ...createHunt(character, meadow), health: 49 };
  const seated = step(wounded, 0, toggle).state;
  const waiting = step(seated, 2999).state;
  const stood = step(waiting, 0, toggle).state;
  expect(stood.sitting).toBe(false);
  const moving = step(stood, 1, {
    ...toggle,
    intent: { ...toggle.intent, movement: { x: 1, y: 0 } },
  });
  expect(moving.state.sitting).toBe(false);
  expect(moving.movement).toEqual({ x: 1, y: 0 });
  expect(step(moving.state, 5998).state.health).toBe(49);
  expect(step(moving.state, 5999).state.health).toBe(50);
});

test("同一幀喝紅藥補滿又受傷時，站立回復重新計時", () => {
  // maxHealth=50, healing=40, damage=2
  // health=48: recovery tick(5500→6000ms) → 49; potion → 50; hurt → 48 = starting health
  const encounter = {
    ...quiet,
    positions: { player: { x: 515, y: 250 }, monsters: { 0: { x: 480, y: 250 } } },
  };
  const wounded = step({ ...createHunt(character, meadow), health: 48 }, 5500).state;
  const provoked = provokeRat(wounded);
  const result = step(provoked, 500, { ...encounter, intent: { potion: true } });

  expect(result.events[0]).toEqual({ type: "potion-used" });
  expect(result.events).toContainEqual({ type: "player-hurt", damage: 2 });
  expect(result.state.health).toBe(48);
  const beforeTick = step(result.state, 5999);
  expect(beforeTick.state.health).toBe(48);
  expect(step(beforeTick.state, 1).state.health).toBe(49);
});

test("SP 站立每 8 秒回復，坐下每 4 秒回復，普攻不補 SP", () => {
  const depleted = createHunt(character, meadow, { health: 50, sp: 1 });
  const attacked = step(depleted, 0, {
    ...quiet,
    positions: { player: { x: 515, y: 250 }, monsters: { 0: { x: 480, y: 250 } } },
    intent: { basicAttack: true },
  });
  expect(attacked.events).toContainEqual(expect.objectContaining({ type: "hit" }));
  expect(attacked.state.sp).toBe(1);

  const standing = step(depleted, 7999).state;
  expect(standing.sp).toBe(1);
  expect(step(standing, 1).state.sp).toBe(2);

  const seated = step(depleted, 0, toggle).state;
  const beforeTick = step(seated, 3999).state;
  expect(beforeTick.sp).toBe(1);
  expect(step(beforeTick, 1).state.sp).toBe(2);
  expect(step(seated, 120_000).state.sp).toBe(13);
});
