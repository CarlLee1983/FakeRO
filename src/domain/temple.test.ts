import { expect, test } from "vitest";
import {
  type Character,
  changeEquipment,
  createCharacter,
  gainEquipment,
  withCharacterStats,
} from "./character";
import {
  advanceHunt,
  createHunt,
  type HuntFrame,
  type HuntState,
  type LootRng,
  monsterPursuit,
} from "./hunt";
import { grassRatCard, mineBlade } from "./items";
import { sunkenTemple, tideGuard } from "./temple";

const rng = { next: () => 0.5 };
const beginner = createCharacter();

function firstTideGuard(state: HuntState) {
  const guard = state.monsters.find(({ kind }) => kind.id === tideGuard.id);
  if (!guard) throw new Error("神殿缺少潮衛");
  return guard;
}

test("沉沒神殿從南側入口入場，三群潮衛沿中央走道分布", () => {
  const { ground, monsters } = createHunt(beginner, sunkenTemple);
  expect(ground.world).toEqual({ width: 1600, height: 1200 });
  expect(ground.arrival).toEqual({ x: 800, y: 1080 });
  expect(ground.entrance).toEqual({ x: 680, y: 1000, width: 240, height: 160 });
  expect(ground.obstacles).toEqual([
    { x: 512, y: 512, width: 96, height: 96 },
    { x: 992, y: 512, width: 96, height: 96 },
    { x: 512, y: 812, width: 96, height: 96 },
    { x: 992, y: 812, width: 96, height: 96 },
    { x: 112, y: 360, width: 588, height: 40 },
    { x: 900, y: 360, width: 588, height: 40 },
    { x: 608, y: 198, width: 64, height: 64 },
    { x: 928, y: 198, width: 64, height: 64 },
  ]);
  expect(
    ground.spawnZones
      .filter(({ kind }) => kind.id === tideGuard.id)
      .map(({ x, y, width, height, count }) => ({ x, y, width, height, count })),
  ).toEqual([
    { x: 720, y: 800, width: 160, height: 120, count: 2 },
    { x: 720, y: 580, width: 160, height: 120, count: 2 },
    { x: 720, y: 410, width: 160, height: 120, count: 2 },
  ]);
  expect(
    monsters.filter(({ kind, health }) => kind.id === tideGuard.id && health === 68),
  ).toHaveLength(6);
});

test("潮衛受擊後以 100 px/s 追擊，在 40 px 內停步並以前搖 600 ms 的近戰反擊", () => {
  const initial = createHunt(beginner, sunkenTemple);
  const guard = firstTideGuard(initial);
  const position = guard.spawnPosition;
  const frame = (distance: number, intent: HuntFrame["intent"] = {}): HuntFrame => ({
    character: beginner,
    positions: {
      player: { x: position.x + distance, y: position.y },
      monsters: { [guard.id]: position },
    },
    intent,
  });

  const close = frame(40);
  const idle = advanceHunt(initial, 0, close, rng);
  const idleGuard = firstTideGuard(idle.state);
  expect(idleGuard.wander?.phase).toBe("pause");
  expect(idleGuard.melee).toBeUndefined();
  expect(idle.events).toEqual([]);

  const reach = frame(48, { basicAttack: true });
  const provoked = advanceHunt(idle.state, 0, reach, rng);
  const pursuingGuard = firstTideGuard(provoked.state);
  expect(provoked.events).toContainEqual({ type: "hit", target: guard.id, damage: 1 });
  expect(pursuingGuard.melee).toBeUndefined();
  expect(monsterPursuit(pursuingGuard, position, reach.positions.player, sunkenTemple)).toEqual({
    x: 100,
    y: 0,
  });

  expect(monsterPursuit(pursuingGuard, position, close.positions.player, sunkenTemple)).toEqual({
    x: 0,
    y: 0,
  });

  const windup = advanceHunt(provoked.state, 0, close, rng);
  const stopped = firstTideGuard(windup.state);
  expect(stopped.melee).toMatchObject({ phase: "windup", remainingMs: 600 });
  expect(monsterPursuit(stopped, position, reach.positions.player, sunkenTemple)).toEqual({
    x: 0,
    y: 0,
  });
  const beforeHit = advanceHunt(windup.state, 599, close, rng);
  expect(beforeHit.events).toEqual([]);
  const hit = advanceHunt(beforeHit.state, 1, close, rng);
  expect(hit.events).toEqual([{ type: "player-hurt", damage: 15 }]);

  const beforeReady = advanceHunt(hit.state, 899, close, rng);
  expect(firstTideGuard(beforeReady.state).melee?.phase).toBe("cooldown");
  const ready = advanceHunt(beforeReady.state, 1, close, rng);
  expect(firstTideGuard(ready.state).melee).toMatchObject({ phase: "windup", remainingMs: 600 });
  expect(ready.events).toEqual([]);
});

test.each([
  { armor: 0.1199, blade: 0.0499, drops: ["leather-armor", "tide-blade"] },
  { armor: 0.1199, blade: 0.05, drops: ["leather-armor"] },
  { armor: 0.12, blade: 0.0499, drops: ["tide-blade"] },
  { armor: 0.12, blade: 0.05, drops: [] },
])(
  "潮衛獎勵 18／6 經驗和 4 金，皮甲與潮紋刀各自擲骰（$armor／$blade）",
  ({ armor, blade, drops }) => {
    const initial = createHunt(beginner, sunkenTemple);
    const guard = initial.monsters.find(({ kind }) => kind.id === tideGuard.id);
    if (!guard) throw new Error("神殿缺少潮衛");
    const { x, y } = guard.spawnPosition;
    const frame = {
      character: beginner,
      positions: { player: { x, y: y + 45 }, monsters: { [guard.id]: guard.spawnPosition } },
      intent: { basicAttack: true },
    };
    const lootRng: LootRng = {
      roll: (_, item) => {
        if (item.id === "leather-armor") return armor;
        if (item.id === "tide-blade") return blade;
        throw new Error(`非預期的掉落 ${item.id}`);
      },
    };
    let result = advanceHunt(initial, 0, frame, rng, lootRng);
    for (let swing = 1; swing < 68; swing += 1) {
      expect(result.events).not.toContainEqual(expect.objectContaining({ type: "kill" }));
      result = advanceHunt(result.state, 550, frame, rng, lootRng);
    }
    expect(result.events).toContainEqual(
      expect.objectContaining({
        type: "kill",
        reward: { baseExperience: 18, jobExperience: 6, money: 4 },
      }),
    );
    expect(result.state.groundDrops.map(({ item }) => item.id)).toEqual(drops);

    const pickup = advanceHunt(result.state, 0, { ...frame, intent: {} }, rng);
    expect(
      pickup.events.flatMap((event) => (event.type === "pickup" ? [event.drop.item.id] : [])),
    ).toEqual(drops);
  },
);

test("相同時間與招式清完三群潮衛後，草鼠卡多回 12 能量且未碰上限", () => {
  const mineHunter = gainEquipment(
    withCharacterStats({
      ...beginner,
      stats: { str: 9, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
      jobLevel: 4,
    }),
    mineBlade,
  );
  const uncarded = changeEquipment(mineHunter, 2, "equip");
  const carded = {
    ...uncarded,
    inventory: {
      ...uncarded.inventory,
      equipment: uncarded.inventory.equipment.map((item) =>
        item.id === 2 ? { ...item, sockets: [grassRatCard.id] } : item,
      ),
    },
  };
  const initial = { ...createHunt(uncarded, sunkenTemple), energy: 27 };

  function defeatThreeGroups(character: Character): number {
    let state = initial;
    let groupIndex = 0;
    for (const zone of initial.ground.spawnZones.filter(({ kind }) => kind.id === tideGuard.id)) {
      const group = initial.monsters.filter(({ spawnZoneId }) => spawnZoneId === zone.id);
      const positions = {
        player: { x: zone.x + 60, y: zone.y + 80 },
        monsters: Object.fromEntries(group.map(({ id, spawnPosition }) => [id, spawnPosition])),
      };
      const steps = [
        { dt: groupIndex === 0 ? 0 : 3500, intent: { spinAttack: true }, event: "spin", kills: 0 },
        { dt: 4500, intent: { spinAttack: true }, event: "spin", kills: 0 },
        { dt: 0, intent: { basicAttack: true }, event: "swing", kills: 1 },
        { dt: 1000, intent: { basicAttack: true }, event: "swing", kills: 1 },
      ];
      for (const { dt, intent, event, kills } of steps) {
        // Energy recovery precedes attack costs, so check both sides of each step.
        expect(state.energy + dt / 1000).toBeLessThan(30);
        const result = advanceHunt(state, dt, { character, positions, intent }, rng);
        expect(result.events).toContainEqual(expect.objectContaining({ type: event }));
        expect(result.events.filter(({ type }) => type === "kill")).toHaveLength(kills);
        expect(result.state.energy).toBeLessThan(30);
        state = result.state;
      }
      groupIndex += 1;
    }
    expect(groupIndex).toBe(3);
    return state.energy;
  }

  expect(defeatThreeGroups(carded) - defeatThreeGroups(uncarded)).toBe(12);
});
