import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt, type HuntState } from "./hunt";
import { abandonedMine } from "./mine";
import { seededRng } from "./rng";
import { sunkenTemple, templeGatekeeper, templePriest } from "./temple";

test("祭司進入攻擊範圍後每 100 ms 檢查一次，失敗的擲骰不觸發前搖", () => {
  const character = createCharacter();
  const initial = createHunt(character, sunkenTemple);
  const priest = initial.monsters.find(({ kind }) => kind.id === templePriest.id);
  if (!priest) throw new Error("神殿缺少祭司");
  const frame = {
    character,
    positions: { player: { x: 360, y: 890 }, monsters: { [priest.id]: { x: 360, y: 560 } } },
    intent: {},
  };
  const rng = seededRng(13);
  const entered = advanceHunt(initial, 99, frame, rng);
  expect(entered.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const firstThink = advanceHunt(entered.state, 1, frame, rng);
  expect(firstThink.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const secondThink = advanceHunt(firstThink.state, 100, frame, rng);
  expect(secondThink.state.monsters[priest.id]?.aimedAttack).toMatchObject({
    type: "beam",
    phase: "windup",
    remainingMs: 1000,
  });
});

test("250 ms 包含兩次思考，保留的 50 ms 會計入下一次", () => {
  const character = createCharacter();
  const initial = createHunt(character, sunkenTemple);
  const priest = initial.monsters.find(({ kind }) => kind.id === templePriest.id);
  if (!priest) throw new Error("神殿缺少祭司");
  const frame = {
    character,
    positions: { player: { x: 360, y: 890 }, monsters: { [priest.id]: { x: 360, y: 560 } } },
    intent: {},
  };

  const ready = advanceHunt(initial, 0, frame, { next: () => 0.5 });
  const rolls = [0.5, 0.5, 0.01].values();
  const rng = { next: () => rolls.next().value ?? 0.5 };
  const coarse = advanceHunt(ready.state, 250, frame, rng);
  expect(coarse.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const early = advanceHunt(coarse.state, 49, frame, rng);
  expect(early.state.monsters[priest.id]?.aimedAttack).toBeUndefined();
  const thirdThink = advanceHunt(early.state, 1, frame, rng);
  expect(thirdThink.state.monsters[priest.id]?.aimedAttack).toMatchObject({ type: "beam" });
});

test("礦甲蟲只在追擊且超過兩格時發動直衝，離開範圍仍計入 5 秒冷卻", () => {
  const character = createCharacter();
  const initial = createHunt(character, abandonedMine);
  const step = (state: HuntState, elapsed: number, distance: number, basicAttack = false) =>
    advanceHunt(
      state,
      elapsed,
      {
        character,
        positions: { player: { x: 760 + distance, y: 830 }, monsters: { 0: { x: 760, y: 830 } } },
        intent: { basicAttack },
      },
      basicAttack ? { next: () => 0.25 } : seededRng(7),
    );
  const idle = step(initial, 100, 65);
  expect(idle.state.monsters[0]?.dash).toBeUndefined();
  const provoked = step(idle.state, 0, 45, true);
  const near = step(provoked.state, 100, 64);
  expect(near.state.monsters[0]?.dash).toBeUndefined();

  const cast = step(near.state, 100, 65);
  expect(cast.state.monsters[0]?.dash?.phase).toBe("windup");
  const charge = step(cast.state, 1200, 100);
  expect(charge.state.monsters[0]?.dash).toBeUndefined();

  const away = step(charge.state, 3000, 200);
  const early = step(away.state, 799, 65);
  expect(early.state.monsters[0]?.dash).toBeUndefined();
  const ready = step(early.state, 1, 65);
  expect(ready.state.monsters[0]?.dash?.phase).toBe("windup");
});

test.each([
  { health: 96, roll: 0.079, casts: true },
  { health: 96, roll: 0.08, casts: false },
  { health: 95, roll: 0.149, casts: true },
  { health: 95, roll: 0.15, casts: false },
])("守門者 HP $health 時扇掃擲骰 $roll 的結果為 $casts", ({ health, roll, casts }) => {
  const character = createCharacter();
  const initial = createHunt(character, sunkenTemple);
  const gatekeeper = initial.monsters.find(({ kind }) => kind.id === templeGatekeeper.id);
  if (!gatekeeper) throw new Error("神殿缺少守門者");
  const state = {
    ...initial,
    monsters: initial.monsters.map((monster) =>
      monster === gatekeeper ? { ...monster, health } : monster,
    ),
  };
  const frame = {
    character,
    positions: { player: { x: 860, y: 230 }, monsters: { [gatekeeper.id]: { x: 770, y: 230 } } },
    intent: {},
  };
  // The eligible beam rolls first and fails. Sweep then has its own draw.
  const rolls = [0.5, roll].values();
  const result = advanceHunt(state, 100, frame, { next: () => rolls.next().value ?? 0.5 });
  expect(result.state.monsters[gatekeeper.id]?.aimedAttack?.type).toBe(casts ? "sweep" : undefined);
});
