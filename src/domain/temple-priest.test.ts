import { expect, test } from "vitest";
import { changeEquipment, createCharacter, gainEquipment } from "./character";
import { advanceHunt, createHunt, type HuntState, monsterPursuit } from "./hunt";
import { leatherArmor, oreBeetleCard } from "./items";
import { sunkenTemple } from "./temple";

const character = createCharacter();
const rng = { next: () => 0.02 };

function priestEncounter() {
  const state = createHunt(character, sunkenTemple);
  const priest = state.monsters.find(
    ({ kind, spawnPosition }) => kind.name === "祭司" && spawnPosition.x < 500,
  );
  if (!priest) throw new Error("神殿西翼缺少祭司");
  const position = { x: 360, y: 560 };
  return { state, priest, position };
}

test("祭司在 360 px 內看得到角色才開始前搖", () => {
  const { state, priest, position } = priestEncounter();
  const tick = (x: number, y: number) =>
    advanceHunt(
      state,
      100,
      {
        character,
        positions: { player: { x, y }, monsters: { [priest.id]: position } },
        intent: {},
      },
      rng,
    ).state.monsters.find(({ id }) => id === priest.id)?.aimedAttack;

  expect(tick(721, 560)).toBeUndefined();
  expect(tick(660, 560)).toBeUndefined();
  expect(tick(360, 920)).toEqual({
    type: "beam",
    phase: "windup",
    remainingMs: 1000,
    facing: { x: 0, y: 1 },
  });
});

test("祭司鎖定直射方向，射線截斷在路徑中的第一根立柱", () => {
  const { state, priest, position } = priestEncounter();
  const frame = (x: number, y: number) => ({
    character,
    positions: { player: { x, y }, monsters: { [priest.id]: position } },
    intent: {},
  });
  const twoPillars = {
    ...state,
    ground: {
      ...state.ground,
      obstacles: [{ x: 700, y: 550, width: 20, height: 20 }, ...state.ground.obstacles],
    },
  };
  const casting = advanceHunt(twoPillars, 100, frame(480, 560), rng);
  const before = advanceHunt(casting.state, 999, frame(640, 550), rng);
  expect(before.events).toEqual([]);
  expect(before.state.monsters.find(({ id }) => id === priest.id)?.aimedAttack).toEqual({
    type: "beam",
    phase: "windup",
    remainingMs: 1,
    facing: { x: 1, y: 0 },
  });
  const fired = advanceHunt(before.state, 1, frame(640, 560), rng);
  expect(fired.events).toEqual([
    { type: "beam-fired", origin: position, end: { x: 512, y: 560 }, width: 16 },
  ]);
  expect(fired.state.health).toBe(casting.state.health);
});

test("角色移到立柱後方，即使仍在未遮擋的直射邊緣也不受傷", () => {
  const { state, priest } = priestEncounter();
  const position = { x: 360, y: 540 };
  const frame = (y: number) => ({
    character,
    positions: { player: { x: 620, y }, monsters: { [priest.id]: position } },
    intent: {},
  });
  const casting = advanceHunt(state, 100, frame(488), rng);
  const exposed = advanceHunt(casting.state, 1000, frame(488), rng);
  const covered = advanceHunt(casting.state, 1000, frame(494), rng);

  expect(exposed.events).toContainEqual({ type: "player-hurt", damage: 17 });
  expect(covered.events).toEqual(exposed.events.filter(({ type }) => type === "beam-fired"));
});

test("祭司定點閒晃，貼身仍以非近戰直射，起手至少間隔 4000 ms", () => {
  const { state, priest, position } = priestEncounter();
  const armoured = changeEquipment(gainEquipment(character, leatherArmor), 2, "equip");
  const protectedCharacter = {
    ...armoured,
    inventory: {
      ...armoured.inventory,
      equipment: armoured.inventory.equipment.map((item) =>
        item.id === 2 ? { ...item, sockets: [oreBeetleCard.id] } : item,
      ),
    },
  };
  const tick = (
    previous: HuntState,
    elapsed: number,
    x: number,
    y: number,
    roll = { next: () => 0.25 },
  ) =>
    advanceHunt(
      previous,
      elapsed,
      {
        character: protectedCharacter,
        positions: { player: { x, y }, monsters: { [priest.id]: position } },
        intent: {},
      },
      roll,
    );
  const priestIn = (current: HuntState) => {
    const found = current.monsters.find(({ id }) => id === priest.id);
    if (!found) throw new Error("戰況缺少原有的祭司");
    return found;
  };
  const walking = tick(tick(state, 0, 360, 930).state, 2125, 360, 930);
  expect(priestIn(walking.state).wander?.phase).toBe("walk");
  expect(
    monsterPursuit(priestIn(walking.state), position, { x: 360, y: 930 }, sunkenTemple).x,
  ).toBeLessThan(0);

  const success = { next: () => 0.02 };
  const cast = tick(walking.state, 75, position.x, position.y, success);
  expect(priestIn(cast.state).aimedAttack).toMatchObject({ phase: "windup", remainingMs: 1000 });
  expect(monsterPursuit(priestIn(cast.state), position, position, sunkenTemple)).toEqual({
    x: 0,
    y: 0,
  });
  const hit = tick(cast.state, 1000, position.x, position.y);
  expect(hit.events).toContainEqual({ type: "player-hurt", damage: 10 });

  const outOfRange = tick(hit.state, 2400, 360, 1000, success);
  const notReady = tick(outOfRange.state, 599, position.x, position.y, success);
  expect(priestIn(notReady.state).aimedAttack).toBeUndefined();
  const ready = tick(notReady.state, 1, position.x, position.y, success);
  expect(priestIn(ready.state).aimedAttack).toMatchObject({ phase: "windup", remainingMs: 1000 });
});

test.each([
  { x: 368, y: 980, hit: true },
  { x: 369, y: 980, hit: false },
  { x: 360, y: 981, hit: false },
])("祭司直射的 16 px 寬度及 420 px 射程（$x, $y）", ({ x, y, hit }) => {
  const { state, priest, position } = priestEncounter();
  const tick = (previous: HuntState, elapsed: number, x: number, y: number) =>
    advanceHunt(
      previous,
      elapsed,
      {
        character,
        positions: { player: { x, y }, monsters: { [priest.id]: position } },
        intent: {},
      },
      rng,
    );
  const cast = tick(state, 100, 360, 860);
  const fired = tick(cast.state, 1000, x, y);
  expect(fired.events).toContainEqual({
    type: "beam-fired",
    origin: position,
    end: { x: 360, y: 980 },
    width: 16,
  });
  expect(fired.events.some(({ type }) => type === "player-hurt")).toBe(hit);
});

test("祭司四區各一隻，入口與四個補生區相隔超過 360 px", () => {
  const initial = createHunt(character, sunkenTemple);
  const priests = initial.monsters.filter(({ kind }) => kind.name === "祭司");
  const zones = sunkenTemple.spawnZones.filter(({ kind }) => kind.name === "祭司");
  const { arrival } = sunkenTemple;
  expect(zones.map(({ x, y, width, height, count }) => ({ x, y, width, height, count }))).toEqual([
    { x: 300, y: 520, width: 120, height: 80, count: 1 },
    { x: 1180, y: 520, width: 120, height: 80, count: 1 },
    { x: 300, y: 820, width: 120, height: 80, count: 1 },
    { x: 1180, y: 820, width: 120, height: 80, count: 1 },
  ]);
  expect(priests).toHaveLength(4);
  // The closest point within either south zone is an inner corner, not its center.
  expect(Math.hypot(arrival.x - 420, arrival.y - 900)).toBeGreaterThan(360);
  expect(Math.hypot(arrival.x - 1180, arrival.y - 900)).toBeGreaterThan(360);
  expect(
    priests.every(
      ({ spawnPosition }) =>
        Math.hypot(arrival.x - spawnPosition.x, arrival.y - spawnPosition.y) > 360,
    ),
  ).toBe(true);
  const tick = advanceHunt(
    initial,
    1000,
    {
      character,
      positions: {
        player: arrival,
        monsters: Object.fromEntries(priests.map(({ id, spawnPosition }) => [id, spawnPosition])),
      },
      intent: {},
    },
    rng,
  );
  expect(tick.events).toEqual([]);
  expect(tick.state.monsters.filter(({ aimedAttack }) => aimedAttack)).toEqual([]);
});

test("祭司以前搖結束時的位置判定直射，而非粗步的終點", () => {
  const { state, priest, position } = priestEncounter();
  const frame = (x: number) => ({
    character,
    positions: { player: { x, y: 900 }, monsters: { [priest.id]: position } },
    intent: {},
  });
  const cast = advanceHunt(state, 100, frame(360), rng);
  const beforeRelease = advanceHunt(cast.state, 990, frame(360), rng);
  const end = frame(372);
  const fired = advanceHunt(
    beforeRelease.state,
    20,
    {
      ...end,
      physics: {
        player: {
          from: frame(360).positions.player,
          to: end.positions.player,
          halfWidth: 13,
          halfHeight: 13,
        },
        monsters: {},
      },
    },
    rng,
  );
  expect(fired.events).toContainEqual({ type: "player-hurt", damage: 17 });
});
