import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceHunt, createHunt, type HuntState } from "../domain/hunt";
import { eastBeesZoneId, meadow, type Point } from "../domain/meadow";
import { huntMonsterVelocity, huntPositions } from "./hunt-motion";

const character = createCharacter();
const rng = { next: () => 0.5 };
const frameMs = 1000 / 60;

function spriteAt(position: Point, center = position) {
  return { ...position, active: true, body: { center, halfWidth: 13, halfHeight: 9 } };
}

function eastBee(hunt: HuntState) {
  const bee = hunt.monsters.find(({ spawnZoneId }) => spawnZoneId === eastBeesZoneId);
  if (!bee) throw new Error("找不到東側刺蜂");
  return bee;
}

test("東側刺蜂衝出追擊範圍的同一幀就取消命中", () => {
  const hunt = createHunt(character, meadow);
  const bee = eastBee(hunt);
  const player = { x: 1300, y: 49 };
  const initial = {
    character,
    intent: {},
    positions: { player, monsters: { [bee.id]: { x: 1300, y: 25 + (400 * frameMs * 10) / 1000 } } },
  };
  const provoked = {
    ...hunt,
    monsters: hunt.monsters.map((monster) =>
      monster.id === bee.id ? { ...monster, provoked: true } : monster,
    ),
  };
  const windup = advanceHunt(
    provoked,
    100,
    { ...initial, positions: { ...initial.positions, player: { x: 1300, y: 35 } } },
    { next: () => 0.02 },
  );
  const dash = advanceHunt(windup.state, 600, initial, rng);
  const beforeCrossing = advanceHunt(
    dash.state,
    frameMs * 10,
    { character, intent: {}, positions: { player, monsters: { [bee.id]: { x: 1300, y: 25 } } } },
    rng,
  );

  // Arcade has stepped 400 px/s north, but POST_UPDATE has yet to move the sprite.
  const sprite = spriteAt({ x: 1300, y: 25 }, { x: 1300, y: 25 - (400 * frameMs) / 1000 });
  const playerSprite = spriteAt(
    { x: player.x - (meadow.playerMovementSpeed * frameMs) / 1000, y: player.y },
    player,
  );
  const positions = huntPositions(playerSprite, new Map([[bee.id, sprite]]));
  const crossed = advanceHunt(
    beforeCrossing.state,
    frameMs,
    { character, positions, intent: {} },
    rng,
  );
  expect(crossed.state.health).toBe(50);
  expect(positions.player).toEqual(player);
  expect(eastBee(crossed.state).returnTarget).toEqual({
    x: 1350,
    y: 500,
  });
});

test("東側刺蜂放棄追擊後逐幀繞過牆，回到補生區", () => {
  let hunt = createHunt(character, meadow);
  const bee = eastBee(hunt);
  hunt = {
    ...hunt,
    monsters: hunt.monsters.map((monster) =>
      monster.id === bee.id ? { ...monster, provoked: true } : monster,
    ),
  };
  let center = { x: 1320, y: 976 };
  let lastCenter = center;
  let abandoned = false;
  for (let frame = 0; frame < 240; frame += 1) {
    const sprite = spriteAt(lastCenter, center);
    const player = spriteAt(abandoned ? { x: 200, y: 600 } : { x: 1320, y: 1110 });
    const positions = huntPositions(player, new Map([[bee.id, sprite]]));
    hunt = advanceHunt(hunt, frameMs, { character, positions, intent: {} }, rng).state;
    const monster = eastBee(hunt);
    abandoned ||= Boolean(monster.returnTarget);
    if (abandoned && !monster.returnTarget) break;

    const velocity = huntMonsterVelocity(
      hunt.ground,
      monster,
      sprite,
      positions.player,
      frameMs / 1000,
    );
    lastCenter = center;
    center = {
      x: center.x + (velocity.x * frameMs) / 1000,
      y: center.y + (velocity.y * frameMs) / 1000,
    };
    const { halfWidth, halfHeight } = sprite.body;
    expect(
      meadow.obstacles.some(
        ({ x, y, width, height }) =>
          center.x + halfWidth > x &&
          center.x - halfWidth < x + width &&
          center.y + halfHeight > y &&
          center.y - halfHeight < y + height,
      ),
    ).toBe(false);
  }

  expect(abandoned).toBe(true);
  expect(eastBee(hunt).returnTarget).toBeUndefined();
  expect(center.x).toBeGreaterThanOrEqual(1250);
  expect(center.x).toBeLessThanOrEqual(1450);
  expect(center.y).toBeGreaterThanOrEqual(420);
  expect(center.y).toBeLessThanOrEqual(580);
});
