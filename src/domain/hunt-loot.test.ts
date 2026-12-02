import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt, type HuntState, type Rng } from "./hunt";
import { meadow } from "./meadow";

const character = createCharacter();
const player = { x: 410, y: 365 };
const fallen = { x: 440, y: 365 };
const noDrop = { next: () => 0.5 };

function killRat(state: HuntState, target: number, rng: Rng) {
  const frame = {
    character,
    positions: { player, monsters: { [target]: fallen } },
    intent: { basicAttack: true },
  };
  const first = advanceHunt(state, 550, frame, rng);
  return advanceHunt(first.state, 550, frame, rng);
}

test("固定亂數依 50% 掉率判斷擊殺時原地掉落的鼠尾", () => {
  const sequence = [0.4999, 0.5].values();
  const rng = {
    next: () => {
      const roll = sequence.next();
      if (roll.done) {
        throw new Error("擊殺之外不應消耗掉落亂數");
      }
      return roll.value;
    },
  };
  const first = killRat(createHunt(character, meadow), 0, rng);
  expect(first.events).toContainEqual(
    expect.objectContaining({ type: "kill", target: 0, drops: ["rat-tail"] }),
  );
  expect(first.state.groundDrops).toEqual([{ material: "rat-tail", position: fallen }]);
  expect(
    advanceHunt(
      first.state,
      550,
      {
        character,
        positions: { player, monsters: { 0: fallen } },
        intent: { basicAttack: true },
      },
      rng,
    ).events,
  ).not.toContainEqual(expect.objectContaining({ type: "kill" }));

  const second = killRat(first.state, 1, rng);
  expect(second.events).toContainEqual(
    expect.objectContaining({ type: "kill", target: 1, drops: [] }),
  );
  expect(second.state.groundDrops).toEqual([]);
  expect(sequence.next().done).toBe(true);
});

test("角色在 64px 內自動拾取，且同一件素材只拾取一次", () => {
  const rng = { next: () => 0 };
  const killed = killRat(createHunt(character, meadow), 0, rng);
  const advanceWalking = (state: HuntState, x: number) =>
    advanceHunt(
      state,
      16,
      {
        character,
        positions: { player: { x, y: fallen.y }, monsters: {} },
        intent: {},
      },
      noDrop,
    );
  const outside = advanceWalking(killed.state, 504.01);
  expect(outside.events).toEqual([]);
  expect(outside.state.groundDrops).toHaveLength(1);

  const inside = advanceWalking(outside.state, 504);
  expect(inside.events).toEqual([{ type: "pickup", material: "rat-tail", position: fallen }]);
  expect(inside.state.groundDrops).toEqual([]);
  expect(advanceWalking(inside.state, 503).events).toEqual([]);
});

test("草鼠死後滿 10 秒才補生，角色距原位置過近時改在同一區的安全位置補生", () => {
  const killed = killRat(createHunt(character, meadow), 0, noDrop);
  const nearbyPlayer = { x: 400, y: 200 };
  const frame = { character, positions: { player: nearbyPlayer, monsters: {} }, intent: {} };
  const early = advanceHunt(killed.state, 9999, frame, noDrop);
  expect(early.state.monsters[0]?.health).toBe(0);
  expect(early.events).toEqual([]);

  const ready = advanceHunt(early.state, 1, frame, noDrop);
  expect(ready.state.monsters[0]?.health).toBe(16);
  const respawn = ready.events.find((event) => event.type === "respawn");
  expect(respawn).toMatchObject({ type: "respawn", target: 0 });
  if (!respawn) {
    throw new Error("預期草鼠補生");
  }
  expect(respawn.position.x).toBeGreaterThanOrEqual(380);
  expect(respawn.position.x).toBeLessThanOrEqual(580);
  expect(respawn.position.y).toBeGreaterThanOrEqual(170);
  expect(respawn.position.y).toBeLessThanOrEqual(330);
  expect(
    Math.hypot(respawn.position.x - nearbyPlayer.x, respawn.position.y - nearbyPlayer.y),
  ).toBeGreaterThan(200);
});

test("整個補生區都在角色 200px 內時，保持死亡直到有安全位置", () => {
  const killed = killRat(createHunt(character, meadow), 0, noDrop);
  const blocked = advanceHunt(
    killed.state,
    10_000,
    {
      character,
      positions: { player: { x: 480, y: 250 }, monsters: {} },
      intent: {},
    },
    noDrop,
  );
  expect(blocked.state.monsters[0]?.health).toBe(0);
  expect(blocked.events).toEqual([]);

  const cleared = advanceHunt(
    blocked.state,
    16,
    {
      character,
      positions: { player: { x: 80, y: 600 }, monsters: {} },
      intent: {},
    },
    noDrop,
  );
  expect(cleared.events).toEqual([
    { type: "respawn", target: 0, position: { x: 430, y: 170 + 160 / 3 } },
  ]);
});
