import { expect, test } from "vitest";
import {
  type Character,
  changeEquipment,
  createCharacter,
  gainEquipment,
  gainLoot,
  withCharacterStats,
} from "./character";
import { advanceHunt, createHunt, type HuntState, monsterPursuit } from "./hunt";
import { ironShieldS1, oreBeetleCard } from "./items";
import type { Point } from "./meadow";
import { sunkenTemple } from "./temple";
import { settleTownTransaction } from "./town-transaction";

const character = withCharacterStats({
  ...createCharacter(),
  stats: { str: 6, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
});
const rng = { next: () => 0.5 };

function gatekeeperEncounter(hunter: Character = character) {
  const state = createHunt(hunter, sunkenTemple);
  const gatekeeper = state.monsters.find(({ kind }) => kind.name === "守門者");
  if (!gatekeeper) throw new Error("神殿缺少守門者");
  return { state, gatekeeper };
}

test("守門者獨自補生，擊倒獎勵包含潮門印 70%、潮紋刀 25%、礦石 20%", () => {
  const { state, gatekeeper } = gatekeeperEncounter();
  expect(gatekeeper.health).toBe(320);
  expect(state.ground.spawnZones.find(({ id }) => id === gatekeeper.spawnZoneId)).toMatchObject({
    x: 700,
    y: 170,
    width: 200,
    height: 120,
    count: 1,
  });

  const weakened = {
    ...state,
    monsters: state.monsters.map((monster) =>
      monster.id === gatekeeper.id ? { ...monster, health: 2 } : monster,
    ),
  };
  const frame = {
    character,
    positions: {
      player: { x: 780, y: 210 },
      monsters: { [gatekeeper.id]: { x: 750, y: 210 } },
    },
    intent: { basicAttack: true },
  };
  const combatRoll = { next: () => 0.25 };
  const kill = (roll: number) => advanceHunt(weakened, 0, frame, combatRoll, { roll: () => roll });
  const atThreshold = kill(0.25);
  expect(atThreshold.events).toContainEqual({ type: "hit", target: gatekeeper.id, damage: 1 });
  expect(atThreshold.state.groundDrops).toHaveLength(0);

  const lethal = {
    ...weakened,
    monsters: weakened.monsters.map((monster) =>
      monster.id === gatekeeper.id ? { ...monster, health: 1 } : monster,
    ),
  };
  const dropsAt = (roll: number) => advanceHunt(lethal, 0, frame, combatRoll, { roll: () => roll });
  const killed = dropsAt(0.2499);
  expect(killed.events).toContainEqual(
    expect.objectContaining({
      type: "kill",
      target: gatekeeper.id,
      reward: { baseExperience: 80, jobExperience: 53 },
    }),
  );
  expect(killed.state.groundDrops.map(({ item }) => item.id)).toEqual([
    "gatekeeper-seal",
    "tide-blade",
  ]);
  expect(dropsAt(0.25).state.groundDrops.map(({ item }) => item.id)).toEqual(["gatekeeper-seal"]);
  expect(dropsAt(0.1999).state.groundDrops.map(({ item }) => item.id)).toEqual([
    "gatekeeper-seal",
    "tide-blade",
    "ore",
    "ore",
    "ore",
  ]);
  expect(dropsAt(0.7).state.groundDrops).toEqual([]);
  expect(killed.state.monsters[gatekeeper.id]).toMatchObject({
    health: 0,
    respawnRemainingMs: 600_000,
  });
});

function pursuitVelocity(state: HuntState, id: number, from: Point, player: Point) {
  const monster = state.monsters[id];
  if (!monster) throw new Error("戰況缺少守門者");
  return monsterPursuit(monster, from, player, state.ground);
}

test("守門者在 200 px 內察覺並隔柱追近，直射冷卻時仍可扇掃", () => {
  const { state, gatekeeper } = gatekeeperEncounter();
  const position = { x: 770, y: 230 };
  const step = (previous: HuntState, dt: number, x: number, y: number) =>
    advanceHunt(
      previous,
      dt,
      {
        character,
        positions: { player: { x, y }, monsters: { [gatekeeper.id]: position } },
        intent: {},
      },
      { next: () => 0.02 },
    );
  const outside = step(state, 100, 569, 230);
  expect(pursuitVelocity(outside.state, gatekeeper.id, position, { x: 569, y: 230 })).toEqual({
    x: 0,
    y: 0,
  });
  const pursuing = step(outside.state, 100, 570, 230);
  expect(pursuing.state.monsters[gatekeeper.id]?.aimedAttack).toBeUndefined();
  expect(pursuitVelocity(pursuing.state, gatekeeper.id, position, { x: 570, y: 230 })).toEqual({
    x: -80,
    y: 0,
  });
  const shot = step(pursuing.state, 100, 770, 20);
  expect(shot.state.monsters[gatekeeper.id]?.aimedAttack).toEqual({
    type: "beam",
    phase: "windup",
    remainingMs: 1000,
    facing: { x: 0, y: -1 },
  });
  expect(pursuitVelocity(shot.state, gatekeeper.id, position, { x: 770, y: 20 })).toEqual({
    x: 0,
    y: 0,
  });
  const fired = step(step(shot.state, 999, 770, 80).state, 1, 770, 80);
  expect(fired.events).toContainEqual(expect.objectContaining({ type: "beam-fired" }));
  const tooFar = step(fired.state, 100, 770, 79);
  expect(tooFar.state.monsters[gatekeeper.id]?.aimedAttack).toBeUndefined();
  const sweep = step(tooFar.state, 100, 770, 80);
  expect(sweep.state.monsters[gatekeeper.id]?.aimedAttack).toEqual({
    type: "sweep",
    phase: "windup",
    remainingMs: 1000,
    facing: { x: 0, y: -1 },
  });
  expect(pursuitVelocity(sweep.state, gatekeeper.id, position, { x: 770, y: 80 })).toEqual({
    x: 0,
    y: 0,
  });
  const dodged = step(sweep.state, 1000, 780, 235);
  expect(dodged.events).toEqual([]);
});

function tick(
  state: HuntState,
  elapsed: number,
  id: number,
  position: Point,
  player: Point,
  hunter = character,
  roll = { next: () => 0.02 },
) {
  return advanceHunt(
    state,
    elapsed,
    { character: hunter, positions: { player, monsters: { [id]: position } }, intent: {} },
    roll,
  );
}

test.each([
  { x: 1320, y: 194, hits: true },
  { x: 1320, y: 195, hits: false },
  { x: 1321, y: 180, hits: false },
])("守門者直射寬 28 px、射程 520 px（$x, $y）", ({ x, y, hits }) => {
  const {
    state,
    gatekeeper: { id },
  } = gatekeeperEncounter();
  const position = { x: 800, y: 180 };
  const cast = tick(state, 100, id, position, { x: 940, y: 180 });
  const fired = tick(cast.state, 1000, id, position, { x, y });
  expect(fired.events).toContainEqual({
    type: "beam-fired",
    origin: position,
    end: { x: 1320, y: 180 },
    width: 28,
  });
  expect(fired.events.some(({ type }) => type === "player-hurt")).toBe(hits);
});

test("守門者直射鎖定起手方向，角色移到小柱後不會命中", () => {
  const {
    state,
    gatekeeper: { id },
  } = gatekeeperEncounter();
  const position = { x: 800, y: 230 };
  const cast = tick(state, 100, id, position, { x: 900, y: 230 });
  const fired = tick(cast.state, 1000, id, position, { x: 1000, y: 230 });
  expect(fired.events).toEqual([
    { type: "beam-fired", origin: position, end: { x: 928, y: 230 }, width: 28 },
  ]);
});

test.each([
  { x: 870, y: 330, hits: true },
  { x: 869, y: 330, hits: false },
  { x: 920, y: 230, hits: true },
  { x: 921, y: 230, hits: false },
])("守門者扇掃命中依照起手鎖定的 90° 扇形、半徑 150 px（$x, $y）", ({ x, y, hits }) => {
  const {
    state,
    gatekeeper: { id },
  } = gatekeeperEncounter();
  const position = { x: 770, y: 230 };
  const target = { x: 820, y: 230 };
  const sweep = tick(state, 100, id, position, target, character, { next: () => 0.06 });
  const before = tick(sweep.state, 999, id, position, { x, y });
  expect(before.events).toEqual([]);
  const struck = tick(before.state, 1, id, position, { x, y });
  expect(struck.events.some(({ type }) => type === "player-hurt")).toBe(hits);
});

test("穿 +0 鐵盾［1］時，甲蟲卡降低中型祭司直射傷害，對大型守門者無效", () => {
  const shieldReady = withCharacterStats({ ...character, baseLevel: 16 });
  const empty = changeEquipment(gainEquipment(shieldReady, ironShieldS1), 3, "equip");
  const ready = gainLoot(empty, { category: "card", ...oreBeetleCard });
  const carded = settleTownTransaction(
    ready,
    { type: "insert-card", equipmentId: 3, socketIndex: 0, cardId: oreBeetleCard.id },
    rng,
  ).character;

  function damageTaken(hunter: Character) {
    const {
      state,
      gatekeeper: { id },
    } = gatekeeperEncounter(hunter);
    const position = { x: 703, y: 230 };
    const right = { x: 780, y: 230 };
    const beyondPillar = { x: 575, y: 230 };
    const shoot = tick(state, 100, id, position, right, hunter);
    const beamHit = tick(shoot.state, 1000, id, position, right, hunter);
    const sweep = tick(beamHit.state, 100, id, position, beyondPillar, hunter);
    const sweepHit = tick(sweep.state, 1000, id, position, beyondPillar, hunter);

    const priest = state.monsters.find(({ kind }) => kind.name === "祭司");
    if (!priest) throw new Error("神殿缺少祭司");
    const priestPosition = { x: 360, y: 560 };
    const priestTarget = { x: 430, y: 560 };
    const priestCast = tick(state, 100, priest.id, priestPosition, priestTarget, hunter);
    const priestHit = tick(priestCast.state, 1000, priest.id, priestPosition, priestTarget, hunter);
    const damage = (result: ReturnType<typeof tick>) =>
      result.events.flatMap((event) => (event.type === "player-hurt" ? [event.damage] : []));
    return [damage(sweepHit), damage(beamHit), damage(priestHit)];
  }

  expect(damageTaken(empty)).toEqual([[15], [15], [11]]);
  expect(damageTaken(carded)).toEqual([[15], [15], [9]]);
});

test("守門者補生 600 秒後仍等待距角色超過 200 px，補生後回滿血並可重新直射", () => {
  const { state, gatekeeper } = gatekeeperEncounter();
  const { id, spawnPosition } = gatekeeper;
  const fallen = {
    ...state,
    monsters: state.monsters.map((monster) =>
      monster.id === id ? { ...monster, health: 0 } : monster,
    ),
  };
  const step = (previous: HuntState, elapsed: number, player: Point) =>
    advanceHunt(
      previous,
      elapsed,
      { character, positions: { player, monsters: {} }, intent: {} },
      rng,
    );
  const waiting = step(fallen, 0, sunkenTemple.arrival);
  const early = step(waiting.state, 599_999, sunkenTemple.arrival);
  expect(early.events).toEqual([]);
  expect(early.state.monsters[id]).toMatchObject({ health: 0, respawnRemainingMs: 1 });
  const blocked = step(early.state, 1, spawnPosition);
  expect(blocked.events).toEqual([]);
  expect(blocked.state.monsters[id]).toMatchObject({ health: 0, respawnRemainingMs: 0 });
  const respawn = step(blocked.state, 0, sunkenTemple.arrival);
  expect(respawn.events).toEqual([{ type: "respawn", target: id, position: spawnPosition }]);
  expect(respawn.state.monsters[id]?.health).toBe(320);
  expect(respawn.state.monsters[id]?.respawnRemainingMs).toBeUndefined();
  const ready = tick(respawn.state, 100, id, spawnPosition, {
    x: spawnPosition.x,
    y: spawnPosition.y - 50,
  });
  expect(ready.state.monsters[id]?.aimedAttack).toMatchObject({ type: "beam", phase: "windup" });
});

test("守門者距補生區中心超過 240 px 放棄追擊並保留所受傷害", () => {
  const {
    state,
    gatekeeper: { id },
  } = gatekeeperEncounter();
  const wounded = {
    ...state,
    monsters: state.monsters.map((monster) =>
      monster.id === id ? { ...monster, health: 125 } : monster,
    ),
  };
  const player = { x: 1280, y: 230 };
  const atLimit = tick(wounded, 0, id, { x: 1040, y: 230 }, player);
  expect(atLimit.state.monsters[id]?.returnTarget).toBeUndefined();

  const beyond = { x: 1041, y: 230 };
  const returning = tick(atLimit.state, 1000, id, beyond, player);
  expect(returning.events).toEqual([]);
  expect(returning.state.monsters[id]).toMatchObject({
    health: 125,
    returnTarget: { x: 800, y: 230 },
  });
  expect(pursuitVelocity(returning.state, id, beyond, player)).toEqual({ x: -80, y: 0 });
});

test("守門者追到門口，角色退出後放棄追擊且不會從補生區再次追出", () => {
  const {
    state,
    gatekeeper: { id },
  } = gatekeeperEncounter();
  const doorway = { x: 800, y: 400 };
  const position = { x: 800, y: 395 };
  const outside = { x: 800, y: 450 };
  const center = { x: 800, y: 230 };
  const tracking = tick(state, 100, id, position, doorway);
  expect(tracking.state.monsters[id]?.tracking).toBe(true);

  const returning = tick(tracking.state, 1000, id, position, outside);
  expect(returning.events).toEqual([]);
  expect(returning.state.monsters[id]).toMatchObject({ returnTarget: center });
  expect(pursuitVelocity(returning.state, id, position, outside)).toEqual({ x: 0, y: -80 });

  const stopped = tick(returning.state, 1000, id, center, { x: 800, y: 401 });
  expect(stopped.state.monsters[id]?.returnTarget).toBeUndefined();
  expect(stopped.state.monsters[id]?.tracking).toBeUndefined();
  expect(stopped.state.monsters[id]?.aimedAttack?.phase).not.toBe("windup");
  expect(pursuitVelocity(stopped.state, id, center, { x: 800, y: 401 })).toEqual({ x: 0, y: 0 });

  const reentered = tick(stopped.state, 1000, id, center, doorway);
  expect(reentered.state.monsters[id]?.tracking).toBe(true);
  expect(reentered.state.monsters[id]?.aimedAttack?.phase).toBe("windup");
});
