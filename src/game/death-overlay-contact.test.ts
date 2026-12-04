import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceHunt, createHunt, type HuntFrame } from "../domain/hunt";
import { abandonedMine, caveBat } from "../domain/mine";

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
    positions: { player, monsters: { 0: { x: 800, y: 830 }, 1: { x: 891, y: 830 } } },
    physics: {
      player: { from: player, to: player, halfWidth: 13, halfHeight: 13 },
      monsters: { 0: beetleBody, 1: beetleBody },
    },
    intent: {},
  };
  const initial = { ...createHunt(character, ground), health: 12 };
  const charging = {
    ...initial,
    monsters: initial.monsters.map((monster) => {
      if (monster.id > 1) return monster;
      const x = monster.id === 0 ? 1 : -1;
      return {
        ...monster,
        provoked: true,
        dash: {
          phase: monster.id === 0 ? ("dashing" as const) : ("windup" as const),
          facing: { x, y: 0 },
          remainingMs: monster.id === 0 ? 400 : 1,
        },
      };
    }),
  };
  const withBatAt = (y: number): HuntFrame => ({
    ...frame,
    positions: { player, monsters: { ...frame.positions.monsters, 2: { x: 850, y } } },
  });
  const terminal = advanceHunt(charging, 50, withBatAt(895), rng);

  expect(terminal.monsterMoves.get(0)).toEqual({ x: 804, y: 830 });
  expect(terminal.monsterMoves.get(1)).toEqual({ x: 874, y: 830 });
  expect(terminal.events).toEqual([
    { type: "player-hurt", damage: 12 },
    { type: "player-death", attacker: { id: 1, facing: { x: -1, y: 0 } } },
  ]);
  const released = charging.monsters.filter(
    ({ id, dash }) => dash && !terminal.state.monsters[id]?.dash,
  );
  expect(released.map(({ id }) => id)).toEqual([0, 1]);
});

test("先結束的直衝優先於固定步末的普攻，不受切分固定步影響", () => {
  const character = createCharacter();
  const rng = { next: () => 0.5 };
  const batZone = abandonedMine.spawnZones.find(({ kind }) => kind === caveBat);
  if (!batZone) throw new Error("礦坑沒有穴蝠補生區");
  const ground = {
    ...abandonedMine,
    obstacles: [],
    spawnZones: [abandonedMine.spawnZones[0], { ...batZone, x: 800, y: 805 }],
  };
  const initial = { ...createHunt(character, ground), health: 7 };
  const bat = initial.monsters.find(({ kind }) => kind === caveBat);
  if (!bat) throw new Error("礦坑沒有穴蝠");
  const beetle = { x: 760, y: 830 };
  const player = { x: 833, y: 830 };
  const frame = (batX: number): HuntFrame => ({
    character,
    positions: { player, monsters: { 0: beetle, [bat.id]: { x: batX, y: 830 } } },
    physics: {
      player: { from: player, to: player, halfWidth: 13, halfHeight: 13 },
      monsters: { 0: { halfWidth: 11, halfHeight: 9 } },
    },
    intent: {},
  });
  const casting = {
    ...initial,
    monsters: initial.monsters.map((monster) =>
      monster.id === 0
        ? {
            ...monster,
            provoked: true,
            dash: { phase: "windup", facing: { x: 1, y: 0 }, remainingMs: 1 } as const,
          }
        : monster,
    ),
  };
  const coarse = advanceHunt(casting, 16, frame(870), rng);
  const early = advanceHunt(casting, 1, frame(875), rng);
  const late = advanceHunt(early.state, 15, frame(870), rng);
  const death = { type: "player-death", attacker: { id: 0, facing: { x: 1, y: 0 } } };
  expect(coarse.events.at(-1)).toEqual(death);
  expect(early.events.at(-1)).toEqual(death);
  expect(late.events).toEqual([]);
  const secondBeetle = { x: 900, y: 830 };
  const twoWindups = {
    ...casting,
    monsters: casting.monsters.map((monster) =>
      monster.id === 1
        ? {
            ...monster,
            provoked: true,
            dash: { phase: "windup", facing: { x: -1, y: 0 }, remainingMs: 0.5 } as const,
          }
        : monster,
    ),
  };
  const end = frame(870);
  const earliest = advanceHunt(
    twoWindups,
    16,
    {
      ...end,
      positions: { player, monsters: { ...end.positions.monsters, 1: secondBeetle } },
      physics: {
        player: { from: player, to: player, halfWidth: 13, halfHeight: 13 },
        monsters: { 0: { halfWidth: 11, halfHeight: 9 }, 1: { halfWidth: 11, halfHeight: 9 } },
      },
    },
    rng,
  );
  expect(earliest.events.at(-1)).toEqual({
    type: "player-death",
    attacker: { id: 1, facing: { x: -1, y: 0 } },
  });
  expect([...earliest.skillReleases.keys()]).toEqual([1]);
});
