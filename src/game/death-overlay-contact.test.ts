import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceHunt, createHunt, type HuntFrame } from "../domain/hunt";
import { abandonedMine, caveBat } from "../domain/mine";
import { lethalAttackSource } from "./death-overlay-contact";

test("城鎮保留致死衝鋒的命中幀，同步撞牆的礦甲蟲只在獵場收招", () => {
  const character = createCharacter();
  const rng = { next: () => 0.5 };
  const beetleZone = abandonedMine.spawnZones[0];
  const batZone = abandonedMine.spawnZones.find(({ kind }) => kind === caveBat);
  if (!batZone) throw new Error("礦坑沒有穴蝠補生區");
  const ground = {
    ...abandonedMine,
    obstacles: [{ x: 815, y: 805, width: 20, height: 50 }],
    spawnZones: [beetleZone, { ...batZone, x: 800, y: 805 }],
  };
  const player = { x: 850, y: 830 };
  const beetleBody = { halfWidth: 11, halfHeight: 9 };
  const frame: HuntFrame = {
    character,
    positions: { player, monsters: { 0: { x: 800, y: 830 }, 1: { x: 890, y: 830 } } },
    chargeGeometry: {
      player: { from: player, to: player, halfWidth: 13, halfHeight: 13 },
      monsters: { 0: beetleBody, 1: beetleBody },
    },
    intent: {},
  };
  const initial = { ...createHunt(character, ground), health: 10 };
  const provoked = {
    ...initial,
    monsters: initial.monsters.map((monster) =>
      monster.id < 2
        ? {
            ...monster,
            provoked: true,
            dash: {
              phase: "windup" as const,
              remainingMs: 800,
              facing: { x: monster.id === 0 ? 1 : -1, y: 0 },
            },
          }
        : monster,
    ),
  };
  const withBatAt = (y: number): HuntFrame => ({
    ...frame,
    positions: { player, monsters: { ...frame.positions.monsters, 2: { x: 850, y } } },
  });
  const warning = advanceHunt(provoked, 450, withBatAt(865), rng).state;
  const charging = advanceHunt(warning, 350, withBatAt(865), rng).state;
  expect(charging.monsters[2]?.melee?.phase).toBe("windup");
  const terminal = advanceHunt(charging, 50, withBatAt(875), rng);

  expect(terminal.monsterMoves.get(0)).toEqual({ x: 804, y: 830 });
  expect(terminal.monsterMoves.get(1)).toEqual({ x: 874, y: 830 });
  expect(terminal.events).toEqual([{ type: "player-hurt", damage: 12 }, { type: "player-death" }]);
  // The bat also finishes its missed bite in the melee pass, before either charge.
  const released = terminal.state.monsters.filter(
    ({ dash, melee }) => dash?.phase === "cooldown" || melee?.phase === "cooldown",
  );
  expect(released.map(({ id }) => id)).toEqual([0, 1, 2]);
  expect(lethalAttackSource(released)?.id).toBe(1);
});
