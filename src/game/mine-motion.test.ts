import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceHunt, createHunt } from "../domain/hunt";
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

  for (let frame = 0; frame < 420; frame += 1) {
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
