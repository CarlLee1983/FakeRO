import { expect, test } from "vitest";
import { createCharacter } from "./character";
import { advanceHunt, createHunt } from "./hunt";
import { previewHuntGround } from "./hunting-ground";
import { grassRat, type Id, meadow, thornBee } from "./meadow";

test("出發綁定所選獵場的補生區與入口，草鼠仍在受擊後近身反擊", () => {
  const character = createCharacter();
  const ground = {
    ...meadow,
    id: "test-ground" as Id<"hunting-ground">,
    arrival: { x: 1190, y: 890 },
    entrance: { x: 1150, y: 850, width: 80, height: 80 },
    spawnZones: [
      {
        id: "test-rat-zone" as Id<"spawn-zone">,
        kind: grassRat,
        x: 1100,
        y: 745,
        width: 100,
        height: 100,
        count: 1,
      },
    ],
  };
  const hunt = createHunt(character, ground);
  expect(hunt.monsters).toHaveLength(1);
  expect(hunt.monsters[0]?.spawnPosition.x).toBe(1125);
  const rng = { next: () => 0.5 };
  const positions = { player: { x: 1175, y: 835 }, monsters: { 0: { x: 1175, y: 810 } } };
  const quiet = advanceHunt(hunt, 500, { character, positions, intent: {} }, rng);
  expect(quiet.events).toEqual([]);
  const provoked = advanceHunt(
    quiet.state,
    0,
    { character, positions, intent: { basicAttack: true } },
    rng,
  );
  const safe = advanceHunt(
    provoked.state,
    500,
    { character, positions: { ...positions, player: { x: 1175, y: 850 } }, intent: {} },
    rng,
  );
  expect(safe.events).toEqual([]);
  const warning = advanceHunt(safe.state, 1000, { character, positions, intent: {} }, rng);
  const hit = advanceHunt(warning.state, 500, { character, positions, intent: {} }, rng);
  expect(hit.events).toEqual([{ type: "player-hurt", damage: 3 }]);
});

test("預覽只列補生區配置的怪物，並合併各掉落表的同類同種物品", () => {
  const ground = {
    ...meadow,
    recommendedLevel: 3,
    spawnZones: [
      meadow.spawnZones[0],
      meadow.spawnZones[1],
      {
        ...meadow.spawnZones[4],
        kind: {
          ...thornBee,
          drops: {
            ...thornBee.drops,
            entries: [
              ...thornBee.drops.entries,
              ...grassRat.drops.entries,
              ...grassRat.drops.entries,
              {
                item: {
                  category: "card" as const,
                  id: "rat-tail" as Id<"card">,
                  name: "同 ID 的卡片",
                },
                chancePerTenThousand: 100,
              },
            ] as const,
          },
        },
      },
    ],
  };
  expect(previewHuntGround(ground)).toMatchObject({
    name: "風車草原",
    recommendedLevel: 3,
    monsters: ["草鼠", "刺蜂"],
    drops: ["鼠尾", "草鼠卡", "蜂針", "短刀", "同 ID 的卡片"],
  });
  const ratOnly = {
    ...ground,
    spawnZones: [meadow.spawnZones[0], { ...meadow.spawnZones[4], count: 0 }],
  };
  expect(previewHuntGround(ratOnly)).toMatchObject({
    monsters: ["草鼠"],
    drops: ["鼠尾", "草鼠卡"],
  });
});

test("使用短衝的被動怪仍等到受擊後才開始前搖", () => {
  const character = createCharacter();
  const sweeper = { ...grassRat, attackPattern: thornBee.attackPattern };
  const ground = {
    ...meadow,
    spawnZones: [{ ...meadow.spawnZones[0], kind: sweeper, count: 1 }],
  };
  const hunt = createHunt(character, ground);
  const rng = { next: () => 0.5 };
  const frame = {
    character,
    positions: { player: { x: 460, y: 230 }, monsters: { 0: { x: 430, y: 230 } } },
    intent: {},
  };
  let next = advanceHunt(hunt, 600, frame, rng);
  expect(next.events).toEqual([]);
  expect(next.state.monsters[0]?.dash).toBeUndefined();

  next = advanceHunt(next.state, 0, { ...frame, intent: { basicAttack: true } }, rng);
  next = advanceHunt(next.state, 600, frame, rng);
  expect(next.events).toEqual([]);
  expect(next.state.monsters[0]?.dash?.phase).toBe("dashing");
});
