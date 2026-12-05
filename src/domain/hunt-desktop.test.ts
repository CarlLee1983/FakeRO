import { expect, test } from "vitest";
import { createCharacter } from "./character";
import {
  advanceHunt,
  createHunt,
  type HuntFrame,
  type HuntPositions,
  type HuntState,
  playerDestination,
} from "./hunt";
import { grassRat, meadow } from "./meadow";

const novice = createCharacter();
const character = { ...novice, jobLevel: 4, skills: { ...novice.skills, basic: 3 } };
const quietPositions = { player: { x: 200, y: 600 }, monsters: {} };
const noDrop = { next: () => 0.5 };

// Keep rats alive after the first deterministic strike for lock-on and retaliation checks.
function createDesktopHunt() {
  return createHunt(character, {
    ...meadow,
    spawnZones: meadow.spawnZones.map((zone) =>
      zone.kind.id === grassRat.id ? { ...zone, kind: { ...zone.kind, health: 34 } } : zone,
    ),
  });
}

function step(
  state: HuntState,
  intent: HuntFrame["intent"] = {},
  positions: HuntPositions = quietPositions,
  dtMs = 0,
) {
  return advanceHunt(state, dtMs, { character, positions, intent }, noDrop);
}

test("坐下時點地面會起身並保留目的地", () => {
  const seated = step(createDesktopHunt(), { toggleSitting: true }).state;
  const destination = { x: 400, y: 400 };
  const intent = { moveTo: destination };
  const walking = step(seated, intent).state;

  expect(walking).toMatchObject({ sitting: false, moveTo: destination });
  expect(step(walking).state).toMatchObject({ moveTo: destination });
});

test("目的地在抵達前持續有效，抵達後停止", () => {
  const destination = { x: 400, y: 400 };
  const walking = step(createDesktopHunt(), { moveTo: destination }).state;
  expect(playerDestination(walking, quietPositions)).toEqual({ x: 400, y: 400 });

  const arrived = { player: destination, monsters: {} };
  expect(playerDestination(walking, arrived)).toBeUndefined();
  expect(step(walking, {}, arrived).state.moveTo).toBeUndefined();
});

test("坐下時點怪物會起身、改為追蹤怪物當前位置，進入 48px 普攻距離後停止移動", () => {
  const walking = step(createDesktopHunt(), { moveTo: { x: 400, y: 400 } }).state;
  const seated = step(walking, { toggleSitting: true }).state;
  const positions = { player: { x: 200, y: 600 }, monsters: { 0: { x: 300, y: 600 } } };
  const locked = step(seated, { lockTarget: 0 }, positions);

  expect(locked.state).toMatchObject({ sitting: false, lockTarget: 0 });
  expect(locked.state.moveTo).toBeUndefined();
  expect(locked.events).toEqual([]);
  expect(playerDestination(locked.state, positions)).toEqual({ x: 300, y: 600 });
  expect(
    playerDestination(locked.state, { ...positions, monsters: { 0: { x: 350, y: 600 } } }),
  ).toEqual({ x: 350, y: 600 });
  expect(
    playerDestination(locked.state, { ...positions, player: { x: 252, y: 600 } }),
  ).toBeUndefined();
});

test("鎖定後只向指定怪物出手，到達普攻距離才開始並依 1294ms 冷卻續打", () => {
  const initial = createDesktopHunt();
  const positions = {
    player: { x: 200, y: 600 },
    monsters: { 0: { x: 249, y: 600 }, 1: { x: 220, y: 600 } },
  };
  const locked = step(initial, { lockTarget: 0 }, positions);
  expect(locked.events).toEqual([]);

  const inRange = { ...positions, player: { x: 201, y: 600 } };
  expect(step(initial, {}, inRange).events).toEqual([]);
  const first = step(locked.state, {}, inRange);
  expect(first.events).toEqual([
    { type: "swing", facing: { x: 48, y: 0 } },
    { type: "hit", target: 0, damage: 17 },
  ]);

  const beforeReady = step(first.state, {}, inRange, 1293);
  expect(beforeReady.events).toEqual([]);
  const next = step(beforeReady.state, {}, inRange, 1);
  expect(next.events).toContainEqual({ type: "hit", target: 0, damage: 17 });
});

test("鎖定中的怪物被打倒時解除鎖定，補生不會恢復舊鎖定", () => {
  const positions = { player: { x: 200, y: 600 }, monsters: { 0: { x: 248, y: 600 } } };
  const first = step(createDesktopHunt(), { lockTarget: 0 }, positions);
  const killed = step(first.state, {}, positions, 1294);

  expect(killed.events).toContainEqual(expect.objectContaining({ type: "kill", target: 0 }));
  expect(killed.state.lockTarget).toBeUndefined();
  expect(
    playerDestination(killed.state, { ...positions, player: { x: 150, y: 600 } }),
  ).toBeUndefined();
  const recovered = step(killed.state, {}, quietPositions, 60_000);
  expect(recovered.events).toContainEqual(expect.objectContaining({ type: "respawn", target: 0 }));
  expect(recovered.state.lockTarget).toBeUndefined();
});

test.each([{}, { moveTo: { x: 450, y: 400 } }])("角色死亡時清除狩獵移動與鎖定 %j", (intent) => {
  const positions = { player: { x: 368, y: 400 }, monsters: { 0: { x: 400, y: 400 } } };
  const wounded = { ...createDesktopHunt(), health: 1 };
  const provoked = step(wounded, { lockTarget: 0 }, { ...positions, player: { x: 355, y: 400 } });
  const fatal = step(provoked.state, intent, positions);

  expect(fatal.events.map(({ type }) => type)).toContain("player-death");
  expect(fatal.state.health).toBe(0);
  expect(fatal.state.lockTarget).toBeUndefined();
  expect(fatal.state.moveTo).toBeUndefined();
  expect(playerDestination(fatal.state, positions)).toBeUndefined();
});

test("點另一隻怪物會切換鎖定和下一次普攻對象", () => {
  const positions = {
    player: { x: 200, y: 600 },
    monsters: { 0: { x: 242, y: 600 }, 1: { x: 248, y: 600 } },
  };
  const first = step(createDesktopHunt(), { lockTarget: 0 }, positions);
  const switched = step(first.state, { lockTarget: 1 }, positions, 1294);

  expect(switched.state.lockTarget).toBe(1);
  expect(switched.events).toContainEqual({ type: "hit", target: 1, damage: 17 });
  expect(switched.events).not.toContainEqual(expect.objectContaining({ type: "hit", target: 0 }));
});

test.each([{}, { lockTarget: 1 }])("點地面會解除鎖定並立刻改走目的地 %j", (intent) => {
  const near = {
    player: { x: 368, y: 400 },
    monsters: { 0: { x: 400, y: 400 }, 1: { x: 350, y: 400 } },
  };
  const warned = step(createDesktopHunt(), { lockTarget: 0 }, near);
  expect(warned.events).toContainEqual({ type: "player-hurt", damage: 2 });

  const moveTo = { x: 310, y: 400 };
  const disengaged = step(warned.state, { ...intent, moveTo }, near);
  expect(disengaged.state.lockTarget).toBeUndefined();
  expect(playerDestination(disengaged.state, near)).toEqual({ x: 310, y: 400 });
  expect(step(disengaged.state, {}, { ...near, player: { x: 352, y: 400 } }, 1294).events).toEqual(
    [],
  );
});

test("被激怒的怪物放棄追擊時，角色繼續鎖定並往牠返程的位置走", () => {
  const close = { player: { x: 515, y: 250 }, monsters: { 0: { x: 480, y: 250 } } };
  const locked = step(createDesktopHunt(), { lockTarget: 0 }, close).state;
  const outsideLeash = { player: { x: 1020, y: 250 }, monsters: { 0: { x: 961, y: 250 } } };
  const returning = step(locked, {}, outsideLeash, 1294).state;
  expect(returning.monsters[0]?.returnTarget).toEqual({ x: 480, y: 250 });
  expect(returning.lockTarget).toBe(0);
  expect(
    playerDestination(returning, { ...outsideLeash, monsters: { 0: { x: 945, y: 250 } } }),
  ).toEqual({ x: 945, y: 250 });
});

test("用紅藥時保留鎖定", () => {
  const positions = { player: { x: 200, y: 600 }, monsters: { 0: { x: 300, y: 600 } } };
  const wounded = { ...createDesktopHunt(), health: 25 };
  const locked = step(wounded, { lockTarget: 0 }, positions).state;
  const potion = step(locked, { potion: true }, positions);

  expect(potion.events).toContainEqual({ type: "potion-used" });
  expect(potion.state.lockTarget).toBe(0);
});

test("離開並回到獵場時，新戰況不沿用先前的鎖定或移動", () => {
  const positions = { player: { x: 200, y: 600 }, monsters: { 0: { x: 230, y: 600 } } };
  const locked = step(createDesktopHunt(), { lockTarget: 0 }, positions);
  expect(locked.state.lockTarget).toBe(0);

  const reentered = step(createDesktopHunt(), {}, positions, 1294);
  expect(reentered.state.lockTarget).toBeUndefined();
  expect(playerDestination(reentered.state, positions)).toBeUndefined();
  expect(reentered.events).toEqual([]);
});

test("切換到觸控時清除舊鎖定，首下普攻命中最近的怪物", () => {
  const positions = {
    player: { x: 200, y: 600 },
    monsters: { 0: { x: 300, y: 600 }, 1: { x: 242, y: 600 } },
  };
  const locked = step(createDesktopHunt(), { lockTarget: 0 }, positions).state;
  const switched = step(locked, { cancelMouseCommand: true, basicAttack: true }, positions);

  expect(switched.state.lockTarget).toBeUndefined();
  expect(switched.events).toEqual([
    { type: "swing", facing: { x: 42, y: 0 } },
    { type: "hit", target: 1, damage: 17 },
  ]);
  expect(playerDestination(step(switched.state).state, positions)).toBeUndefined();
});

test("切換到觸控時清除舊目的地，搖桿移動與喝紅藥可在同一幀執行", () => {
  const wounded = { ...createDesktopHunt(), health: 25 };
  const walking = step(wounded, { moveTo: { x: 400, y: 400 } }).state;
  const switched = step(walking, {
    cancelMouseCommand: true,
    movement: { x: 0, y: -1 },
    potion: true,
  });

  expect(switched.movement).toEqual({ x: 0, y: -1 });
  expect(switched.events).toEqual([{ type: "potion-used" }]);
  expect(switched.state.moveTo).toBeUndefined();
  expect(playerDestination(step(switched.state).state, quietPositions)).toBeUndefined();
});

test("只取消滑鼠指令時維持坐下，同幀的新目的地仍讓角色起身", () => {
  const walking = step(createDesktopHunt(), { moveTo: { x: 400, y: 400 } }).state;
  const seated = step(walking, { toggleSitting: true }).state;
  const switched = step(seated, { cancelMouseCommand: true });
  expect(switched.state.sitting).toBe(true);
  expect(switched.state.moveTo).toBeUndefined();

  const withNewDestination = step(seated, {
    cancelMouseCommand: true,
    moveTo: { x: 300, y: 400 },
  });
  expect(withNewDestination.state.sitting).toBe(false);
  expect(playerDestination(withNewDestination.state, quietPositions)).toEqual({ x: 300, y: 400 });
});
