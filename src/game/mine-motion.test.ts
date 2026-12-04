import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceHunt, createHunt, type HuntMonster } from "../domain/hunt";
import { abandonedMine } from "../domain/mine";
import { huntMonsterVelocity } from "./hunt-motion";

test("礦甲蟲放棄追擊後繞過中央礦柱，回到南側補生區", () => {
  const character = createCharacter();
  const rng = { next: () => 0.5 };
  const hunt = createHunt(character, abandonedMine);
  const provoked = advanceHunt(
    hunt,
    0,
    {
      character,
      positions: { player: { x: 800, y: 830 }, monsters: { 0: { x: 760, y: 830 } } },
      intent: { basicAttack: true },
    },
    rng,
  );
  const player = abandonedMine.arrival;
  let state = provoked.state;
  let center = { x: 800, y: 300 };
  const dt = 1000 / 60;
  const halfWidth = 11;
  const halfHeight = 9;

  for (let frame = 0; frame < 600; frame += 1) {
    state = advanceHunt(
      state,
      dt,
      { character, positions: { player, monsters: { 0: center } }, intent: {} },
      rng,
    ).state;
    const beetle = state.monsters[0];
    if (!beetle) throw new Error("沒有入口礦甲蟲");
    if (!beetle.returnTarget) break;
    const velocity = huntMonsterVelocity(
      abandonedMine,
      beetle,
      { active: true, body: { center, halfWidth, halfHeight } },
      player,
      dt / 1000,
    );
    center = { x: center.x + (velocity.x * dt) / 1000, y: center.y + (velocity.y * dt) / 1000 };
    expect(
      abandonedMine.obstacles.some(
        ({ x, y, width, height }) =>
          center.x + halfWidth > x &&
          center.x - halfWidth < x + width &&
          center.y + halfHeight > y &&
          center.y - halfHeight < y + height,
      ),
    ).toBe(false);
  }

  expect(state.monsters[0]?.returnTarget).toBeUndefined();
  expect(center.x).toBeGreaterThanOrEqual(720);
  expect(center.x).toBeLessThanOrEqual(880);
  expect(center.y).toBeGreaterThanOrEqual(790);
  expect(center.y).toBeLessThanOrEqual(910);
});

test("穴蝠隔柱察覺，咬擊落空後繼續繞柱直到咬中", () => {
  const character = createCharacter();
  const rng = { next: () => 0.5 };
  let state = createHunt(character, abandonedMine);
  const bat = state.monsters.find(({ kind }) => kind.name === "穴蝠");
  if (!bat) throw new Error("礦坑沒有穴蝠");
  const player = { x: 550, y: 572 };
  const halfWidth = 11;
  const halfHeight = 9;
  const dt = 1000 / 60;
  function velocity(monster: HuntMonster, center: { x: number; y: number }) {
    return huntMonsterVelocity(
      abandonedMine,
      monster,
      { active: true, body: { center, halfWidth, halfHeight } },
      player,
      dt / 1000,
    );
  }
  expect(velocity(bat, { x: 550, y: 330 })).toEqual({ x: 0, y: 0 });
  expect(velocity(bat, { x: 550, y: 332 })).toEqual({ x: 0, y: 32_000 / 120 });
  const chasing = velocity(bat, { x: 462, y: 436 });
  expect(Math.hypot(chasing.x, chasing.y)).toBeCloseTo(32_000 / 120);
  expect(chasing.x).toBeGreaterThan(0);
  expect(chasing.y / Math.hypot(chasing.x, chasing.y)).toBeLessThan(50 / 160);

  let center = { x: 523, y: 596 };
  const advance = (elapsed: number) =>
    advanceHunt(
      state,
      elapsed,
      { character, positions: { player, monsters: { [bat.id]: center } }, intent: {} },
      rng,
    ).state;
  state = advance(0);
  expect(state.monsters[bat.id]?.melee?.phase).toBe("windup");
  state = advance(400);
  expect(state.health).toBe(50);
  for (let frame = 0; frame < 120 && state.health === 50; frame += 1) {
    const current = state.monsters[bat.id];
    if (!current) throw new Error("穴蝠消失");
    const movement = velocity(current, center);
    center = { x: center.x + (movement.x * dt) / 1000, y: center.y + (movement.y * dt) / 1000 };
    expect(center.x - halfWidth >= 536 || center.y - halfHeight >= 586).toBe(true);
    state = advance(dt);
  }
  expect(state.health).toBe(43);
});

test.each([
  { start: { x: 547, y: 530 }, player: { x: 307, y: 530 } },
  // The center line clears before the body can turn the corner, still over 240 px away.
  { start: { x: 531, y: 596 }, player: { x: 550, y: 357 } },
])("隔柱察覺後，繞行暫時超出 240 px 仍追得上 $player", ({ start, player }) => {
  const character = createCharacter();
  const rng = { next: () => 0.5 };
  let state = createHunt(character, abandonedMine);
  const bat = state.monsters.find(({ kind }) => kind.name === "穴蝠");
  if (!bat) throw new Error("礦坑沒有穴蝠");
  const { id } = bat;
  let center = start;
  const dt = 1000 / 60;
  for (let frame = 0; frame < 180 && state.health === 50; frame += 1) {
    state = advanceHunt(
      state,
      dt,
      { character, positions: { player, monsters: { [id]: center } }, intent: {} },
      rng,
    ).state;
    const current = state.monsters[id];
    if (!current) throw new Error("穴蝠消失");
    const { x, y } = huntMonsterVelocity(
      abandonedMine,
      current,
      { active: true, body: { center, halfWidth: 11, halfHeight: 9 } },
      player,
      dt / 1000,
    );
    center = { x: center.x + (x * dt) / 1000, y: center.y + (y * dt) / 1000 };
  }
  expect(state.health).toBe(43);
});
