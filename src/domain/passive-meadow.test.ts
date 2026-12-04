import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt, type HuntFrame, type HuntState, monsterPursuit } from "./hunt";
import { grassRat, meadow, thornBee } from "./meadow";
import { confineWanderingMonster } from "./wander";

const character = createCharacter();
const noDrop = { next: () => 0.5 };

function frameOf(
  player: { x: number; y: number },
  monsters: HuntFrame["positions"]["monsters"],
  intent: HuntFrame["intent"] = {},
): HuntFrame {
  return { character, positions: { player, monsters }, intent };
}

function runFor(state: HuntState, totalMs: number, stepMs: number, frame: HuntFrame) {
  let current = state;
  const events = [];
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    const result = advanceHunt(current, stepMs, frame, noDrop);
    current = result.state;
    events.push(...result.events);
  }
  return { state: current, events };
}

test("未被命中的草鼠，角色站在旁邊十秒也不出手、不追上來", () => {
  const rat = createHunt(character, meadow).monsters[0];
  if (!rat) throw new Error("缺少草鼠");
  const position = rat.spawnPosition;
  const frame = frameOf({ x: position.x + 10, y: position.y }, { 0: position });
  const result = runFor(createHunt(character, meadow), 10_000, 100, frame);

  expect(result.events).toEqual([]);
  expect(result.state.health).toBe(50);
  expect(result.state.monsters[0]?.melee).toBeUndefined();
  expect(result.state.monsters[0]?.provoked).toBeUndefined();
  const speed = Math.hypot(
    monsterPursuit(result.state.monsters[0] ?? rat, position, frame.positions.player, meadow).x,
    monsterPursuit(result.state.monsters[0] ?? rat, position, frame.positions.player, meadow).y,
  );
  expect(speed).toBeLessThanOrEqual(40);
});

test("未激怒的草鼠不朝角色移動，激怒後同樣條件會逼近到停步距離", () => {
  const start = createHunt(character, meadow).monsters[0];
  if (!start) throw new Error("缺少草鼠");
  const player = { x: start.spawnPosition.x + 200, y: start.spawnPosition.y };
  const towardPlayer = (initial: HuntState) => {
    let state = initial;
    let position = start.spawnPosition;
    for (let step = 0; step < 100; step += 1) {
      state = advanceHunt(state, 100, frameOf(player, { 0: position }), { next: () => 0 }).state;
      const rat = state.monsters[0] ?? start;
      const velocity = monsterPursuit(rat, position, player, meadow);
      position = { x: position.x + velocity.x * 0.1, y: position.y + velocity.y * 0.1 };
    }
    return Math.hypot(player.x - position.x, player.y - position.y);
  };

  expect(towardPlayer(createHunt(character, meadow))).toBeGreaterThanOrEqual(200);
  const angry = { ...createHunt(character, meadow), monsters: [{ ...start, provoked: true }] };
  expect(towardPlayer(angry)).toBeLessThanOrEqual(32);
});

test("閒晃的停頓時間由注入的 Rng 決定", () => {
  const frame = frameOf({ x: 900, y: 600 }, { 0: { x: 430, y: 223.33 } });
  const short = advanceHunt(createHunt(character, meadow), 0, frame, { next: () => 0 });
  const long = advanceHunt(createHunt(character, meadow), 0, frame, { next: () => 0.99 });

  expect(short.state.monsters[0]?.wander).toEqual({ phase: "pause", remainingMs: 1500 });
  expect(long.state.monsters[0]?.wander).toEqual({ phase: "pause", remainingMs: 3975 });
});

test("停頓結束後由 Rng 選出補生區內的目標點，朝它走到抵達為止", () => {
  const frame = frameOf({ x: 900, y: 600 }, { 0: { x: 430, y: 223.33 } });
  const paused = advanceHunt(createHunt(character, meadow), 0, frame, { next: () => 0 });
  const walking = advanceHunt(paused.state, 1500, frame, { next: () => 0.5 });
  const wander = walking.state.monsters[0]?.wander;

  // 目標點 (480, 250)：補生區 380..580 x 170..330 內縮 8px 後的中心。
  expect(wander?.phase).toBe("walk");
  if (wander?.phase !== "walk") throw new Error("應該在閒晃行走");
  expect(wander.remainingMs).toBeCloseTo(1416.7, 0);
  expect(wander.direction.x).toBeCloseTo(0.882, 2);
  expect(wander.direction.y).toBeCloseTo(0.471, 2);
  const walkingRat = walking.state.monsters[0];
  if (!walkingRat) throw new Error("缺少草鼠");
  const velocity = monsterPursuit(
    walkingRat,
    {
      x: 430,
      y: 223.33,
    },
    frame.positions.player,
    meadow,
  );
  expect(velocity.x).toBeCloseTo(35.3, 1);
  expect(velocity.y).toBeCloseTo(18.8, 1);
});

test("草鼠閒晃一百分鐘的模擬步進也不離開自己的補生區", () => {
  let seed = 7;
  const rng = {
    next: () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    },
  };
  let state = createHunt(character, meadow);
  const monster = state.monsters[0];
  const zone = meadow.spawnZones.find(({ id }) => id === monster?.spawnZoneId);
  if (!monster || !zone) throw new Error("缺少草鼠或補生區");
  let position = monster.spawnPosition;
  let moved = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let step = 0; step < 60_000; step += 1) {
    const result = advanceHunt(state, 100, frameOf({ x: 900, y: 600 }, { 0: position }), rng);
    state = result.state;
    const velocity = monsterPursuit(
      state.monsters[0] ?? monster,
      position,
      { x: 900, y: 600 },
      meadow,
    );
    position = { x: position.x + velocity.x * 0.1, y: position.y + velocity.y * 0.1 };
    moved += Math.hypot(velocity.x, velocity.y) > 0 ? 1 : 0;
    minX = Math.min(minX, position.x);
    maxX = Math.max(maxX, position.x);
    minY = Math.min(minY, position.y);
    maxY = Math.max(maxY, position.y);
  }
  expect(minX).toBeGreaterThanOrEqual(zone.x);
  expect(maxX).toBeLessThanOrEqual(zone.x + zone.width);
  expect(minY).toBeGreaterThanOrEqual(zone.y);
  expect(maxY).toBeLessThanOrEqual(zone.y + zone.height);
  expect(moved).toBeGreaterThan(1000);
});

test("碰撞推擠後，停頓的草鼠仍留在補生區，激怒後則能跨過邊界", () => {
  const displaced = { x: 379.3, y: 178 };
  const outsidePlayer = { x: 346, y: 178 };
  const initial = createHunt(character, meadow);
  const paused = advanceHunt(
    initial,
    0,
    frameOf(outsidePlayer, { 0: { x: 380.4, y: 178 } }),
    noDrop,
  ).state;
  const passiveRat = paused.monsters[0];
  if (!passiveRat) throw new Error("缺少草鼠");

  expect(passiveRat.wander?.phase).toBe("pause");
  const confined = confineWanderingMonster(passiveRat, displaced, meadow);
  expect(confined).toEqual({ x: 380, y: 178 });

  const hit = advanceHunt(
    paused,
    0,
    frameOf(outsidePlayer, { 0: confined }, { basicAttack: true }),
    noDrop,
  );
  expect(hit.events).toContainEqual({ type: "hit", target: 0, damage: 8 });
  const provokedRat = hit.state.monsters[0];
  if (!provokedRat) throw new Error("缺少草鼠");
  expect(confineWanderingMonster(provokedRat, displaced, meadow)).toEqual(displaced);
});

test("普攻命中一隻草鼠後牠激怒追擊並在前搖後反擊，同群其他草鼠不受影響", () => {
  const frame = frameOf(
    { x: 400, y: 400 },
    { 0: { x: 430, y: 400 }, 1: { x: 400, y: 430 } },
    { basicAttack: true },
  );
  const hit = advanceHunt(createHunt(character, meadow), 0, frame, noDrop);
  expect(hit.events).toContainEqual({ type: "hit", target: 0, damage: 8 });
  expect(hit.state.monsters[0]?.provoked).toBe(true);
  expect(hit.state.monsters[1]?.provoked).toBeUndefined();

  const quiet = frameOf({ x: 400, y: 400 }, frame.positions.monsters);
  expect(hit.state.monsters[0]?.melee).toEqual({
    phase: "windup",
    remainingMs: 500,
    facing: { x: -30, y: 0 },
  });
  const windup = advanceHunt(hit.state, 100, quiet, noDrop);
  expect(windup.state.monsters[0]?.melee).toEqual({
    phase: "windup",
    remainingMs: 400,
    facing: { x: -30, y: 0 },
  });
  expect(windup.state.monsters[1]?.melee).toBeUndefined();

  const strike = advanceHunt(windup.state, 400, quiet, noDrop);
  expect(strike.events).toEqual([{ type: "player-hurt", damage: 3 }]);
  expect(strike.state.monsters[1]?.melee).toBeUndefined();

  const rat = strike.state.monsters[0];
  if (!rat) throw new Error("缺少草鼠");
  const farAway = monsterPursuit(
    { ...rat, melee: undefined },
    { x: 1000, y: 400 },
    { x: 400, y: 400 },
    meadow,
  );
  expect(farAway).toEqual({ x: -128, y: 0 });
});

test("迴旋斬命中的每一隻草鼠都激怒，沒被打到的不連帶激怒", () => {
  const frame = frameOf(
    { x: 0, y: 0 },
    { 0: { x: 48, y: 64 }, 1: { x: -65, y: 0 }, 2: { x: 80.01, y: 0 } },
    { spinAttack: true },
  );
  const initial = createHunt(character, meadow);
  const sturdy = {
    ...initial,
    monsters: initial.monsters.map((monster) => ({ ...monster, health: 30 })),
  };
  const result = advanceHunt(sturdy, 0, frame, noDrop);

  expect(result.state.monsters.slice(0, 3).map(({ provoked }) => provoked)).toEqual([
    true,
    true,
    undefined,
  ]);
});

test("被打死的草鼠補生後回到被動怪", () => {
  const hit1 = advanceHunt(
    createHunt(character, meadow),
    0,
    frameOf({ x: 0, y: 0 }, { 0: { x: 30, y: 0 } }, { basicAttack: true }),
    noDrop,
  );
  const hit2 = advanceHunt(
    { ...hit1.state, basicCooldownMs: 0 },
    0,
    frameOf({ x: 0, y: 0 }, { 0: { x: 30, y: 0 } }, { basicAttack: true }),
    noDrop,
  );
  const hit3 = advanceHunt(
    { ...hit2.state, basicCooldownMs: 0 },
    0,
    frameOf({ x: 0, y: 0 }, { 0: { x: 30, y: 0 } }, { basicAttack: true }),
    noDrop,
  );
  const lethal = advanceHunt(
    { ...hit3.state, basicCooldownMs: 0 },
    0,
    frameOf({ x: 0, y: 0 }, { 0: { x: 30, y: 0 } }, { basicAttack: true }),
    noDrop,
  );
  expect(lethal.state.monsters[0]?.health).toBe(0);
  const waiting = advanceHunt(lethal.state, 0, frameOf({ x: 900, y: 1000 }, {}), noDrop);
  const respawned = advanceHunt(waiting.state, 10_000, frameOf({ x: 900, y: 1000 }, {}), noDrop);
  expect(respawned.state.monsters[0]?.health).toBe(16);
  expect(respawned.state.monsters[0]?.provoked).toBeUndefined();
});

test("刺蜂靠近角色時不出手，命中後才以短衝反擊", () => {
  const bee = createHunt(character, meadow).monsters.find(({ kind }) => kind.id === thornBee.id);
  if (!bee) throw new Error("缺少刺蜂");
  const position = { x: 1300, y: 500 };
  const player = { x: 1325, y: 500 };
  const frame = frameOf(player, { [bee.id]: position });
  const nearby = runFor(createHunt(character, meadow), 10_000, 100, frame);
  expect(nearby.events).toEqual([]);
  expect(nearby.state.monsters[bee.id]?.dash).toBeUndefined();

  const warning = advanceHunt(nearby.state, 0, { ...frame, intent: { basicAttack: true } }, noDrop);
  expect(warning.state.monsters[bee.id]?.dash).toMatchObject({
    phase: "windup",
    remainingMs: 600,
  });
  const dashing = advanceHunt(warning.state, 600, frame, noDrop);
  expect(dashing.state.monsters[bee.id]?.dash?.phase).toBe("dashing");
  const strike = advanceHunt(dashing.state, 180, frame, noDrop);
  expect(strike.events).toContainEqual({ type: "player-hurt", damage: 7 });
});

test("資料表：草鼠 8、刺蜂 2，補生 10 秒，補生區散布全圖且不含入口安全區", () => {
  const monsters = createHunt(character, meadow).monsters;
  expect(monsters.filter(({ kind }) => kind.id === grassRat.id)).toHaveLength(8);
  expect(monsters.filter(({ kind }) => kind.id === thornBee.id)).toHaveLength(2);
  expect(meadow.respawn).toEqual({ delayMs: 10_000, clearance: 200 });

  const { entrance, obstacles, world } = meadow;
  for (const zone of meadow.spawnZones) {
    const halfWidth = zone.kind.id === thornBee.id ? 13 : 11;
    const halfHeight = 9;
    const footprint = {
      x: zone.x - halfWidth,
      y: zone.y - halfHeight,
      width: zone.width + halfWidth * 2,
      height: zone.height + halfHeight * 2,
    };
    expect(footprint.x, zone.id).toBeGreaterThanOrEqual(0);
    expect(footprint.y, zone.id).toBeGreaterThanOrEqual(0);
    expect(footprint.x + footprint.width, zone.id).toBeLessThanOrEqual(world.width);
    expect(footprint.y + footprint.height, zone.id).toBeLessThanOrEqual(world.height);
    for (const blocked of [entrance, ...obstacles]) {
      expect(rectGap(footprint, blocked), zone.id).toBeGreaterThan(0);
    }
  }
  const centers = meadow.spawnZones.map((zone) => ({
    x: zone.x + zone.width / 2,
    y: zone.y + zone.height / 2,
  }));
  expect(centers.filter(({ x }) => x < 800).length).toBeGreaterThanOrEqual(2);
  expect(centers.filter(({ x }) => x >= 800).length).toBeGreaterThanOrEqual(2);
  expect(centers.filter(({ y }) => y < 600).length).toBeGreaterThanOrEqual(2);
  expect(centers.filter(({ y }) => y >= 600).length).toBeGreaterThanOrEqual(2);
});

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width));
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height));
  return Math.hypot(dx, dy);
}

test("刺蜂補生區離入口安全區與最近的草鼠補生區至少 420 px", () => {
  const ratZones = meadow.spawnZones.filter(({ kind }) => kind.id === grassRat.id);
  const nearest = ratZones.reduce((a, b) =>
    rectGap(a, meadow.entrance) <= rectGap(b, meadow.entrance) ? a : b,
  );
  expect(nearest.id).toBe("southwest-rats");

  const beeZones = meadow.spawnZones.filter(({ kind }) => kind.id === thornBee.id);
  expect(beeZones).toHaveLength(2);
  for (const zone of beeZones) {
    expect(rectGap(zone, nearest), zone.id).toBeGreaterThanOrEqual(420);
    expect(rectGap(zone, meadow.entrance), zone.id).toBeGreaterThanOrEqual(420);
  }
});
