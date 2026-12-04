import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt, type HuntState, monsterPursuit } from "./hunt";
import { meadow, type Point } from "./meadow";
import { confineWanderingMonster } from "./wander";

const character = createCharacter();
const noDrop = { next: () => 0.5 };

function step(
  state: HuntState,
  id: number,
  monster: Point,
  player: Point,
  dtMs = 0,
  basicAttack = false,
  rng = noDrop,
) {
  return advanceHunt(
    state,
    dtMs,
    { character, positions: { player, monsters: { [id]: monster } }, intent: { basicAttack } },
    rng,
  );
}

test("受傷草鼠超過自己的補生區中心 480 px 就停止攻擊，走回去後得再被打中才反擊", () => {
  const initial = createHunt(character, meadow);
  const provoked = step(initial, 0, { x: 480, y: 250 }, { x: 515, y: 250 }, 0, true);
  const atLimit = { x: 960, y: 250 };
  const playerAtLimit = { x: 995, y: 250 };
  const warning = step(provoked.state, 0, atLimit, playerAtLimit);
  expect(warning.state.monsters[0]?.melee?.phase).toBe("windup");

  const outside = { x: 961, y: 250 };
  const abandoned = step(warning.state, 0, outside, playerAtLimit, 500);
  const rat = abandoned.state.monsters[0];
  if (!rat) throw new Error("缺少草鼠");
  expect(abandoned.events).toEqual([]);
  expect(rat.health).toBe(8);
  expect(rat.melee).toBeUndefined();
  expect(monsterPursuit(rat, outside, { x: 200, y: 600 }, meadow)).toEqual({ x: -128, y: 0 });
  expect(confineWanderingMonster(rat, outside, meadow)).toEqual(outside);

  const nearingHome = step(abandoned.state, 0, { x: 585, y: 250 }, { x: 610, y: 250 }, 500);
  expect(nearingHome.events).toEqual([]);
  expect(nearingHome.state.monsters[0]?.melee).toBeUndefined();

  const home = { x: 580, y: 250 };
  const nearby = { x: 610, y: 250 };
  const arrived = step(nearingHome.state, 0, home, nearby, 500);
  expect(arrived.state.monsters[0]?.health).toBe(8);
  expect(step(arrived.state, 0, home, nearby, 500).events).toEqual([]);

  const hit = step(arrived.state, 0, home, nearby, 550, true, { next: () => 0.25 });
  expect(hit.events).toContainEqual({ type: "hit", target: 0, damage: 4 });
  expect(step(hit.state, 0, home, nearby, 500).events).toEqual([
    { type: "player-hurt", damage: 3 },
  ]);
});

test("刺蜂的短衝越過上限會取消命中，回補生區前不重新追擊", () => {
  const initial = createHunt(character, meadow);
  const bee = initial.monsters.find(({ kind }) => kind.id === "thorn-bee");
  if (!bee) throw new Error("缺少刺蜂");

  const inside = { x: 900, y: 500 };
  const outside = { x: 869, y: 500 };
  const nearby = { x: 850, y: 500 };
  const hit = step(initial, bee.id, { x: 1300, y: 500 }, { x: 1260, y: 500 }, 0, true);
  const dashed = step(hit.state, bee.id, inside, { x: 800, y: 500 }, 600);
  const cooled = step(dashed.state, bee.id, inside, { x: 800, y: 500 }, 180);
  const pursued = step(cooled.state, bee.id, inside, { x: 800, y: 500 }, 720);
  const pursuingBee = pursued.state.monsters[bee.id];
  if (!pursuingBee) throw new Error("缺少刺蜂");
  expect(monsterPursuit(pursuingBee, inside, { x: 800, y: 500 }, meadow)).toEqual({
    x: -160,
    y: 0,
  });

  const winding = step(pursued.state, bee.id, inside, nearby);
  const dashing = step(winding.state, bee.id, inside, nearby, 600);
  expect(dashing.state.monsters[bee.id]?.dash?.phase).toBe("dashing");

  const returning = step(dashing.state, bee.id, outside, nearby, 180);
  expect(returning.events).toEqual([]);
  expect(returning.state.monsters[bee.id]?.dash).toBeUndefined();
  const returningBee = returning.state.monsters[bee.id];
  if (!returningBee) throw new Error("缺少刺蜂");
  expect(monsterPursuit(returningBee, outside, nearby, meadow)).toEqual({ x: 160, y: 0 });

  const nearlyHome = step(returning.state, bee.id, { x: 1249, y: 500 }, { x: 1179, y: 500 });
  expect(nearlyHome.state.monsters[bee.id]?.dash).toBeUndefined();
  const home = step(nearlyHome.state, bee.id, { x: 1250, y: 500 }, { x: 1179, y: 500 });
  expect(home.state.monsters[bee.id]?.dash).toBeUndefined();
});
