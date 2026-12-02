import { expect, test } from "vitest";
import { createCharacter } from "../domain/character";
import { advanceHunt, createHunt } from "../domain/hunt";
import { sunkenTemple, templeGatekeeper } from "../domain/temple";
import { huntMonsterVelocity } from "./hunt-motion";

test("守門者隔小柱察覺後，沿不撞柱的路徑追近並開始直射", () => {
  const character = createCharacter();
  let state = createHunt(character, sunkenTemple);
  const gatekeeper = state.monsters.find(({ kind }) => kind.id === templeGatekeeper.id);
  if (!gatekeeper) throw new Error("神殿缺少守門者");
  const { id } = gatekeeper;
  const rng = { next: () => 0.5 };
  const player = { x: 570, y: 230 };
  const dt = 1000 / 60;
  const halfWidth = 11;
  const halfHeight = 9;
  let center = { x: 770, y: 230 };
  let startedBeam = false;

  for (let frame = 0; frame < 180; frame += 1) {
    state = advanceHunt(
      state,
      dt,
      { character, positions: { player, monsters: { [id]: center } }, intent: {} },
      rng,
    ).state;
    const monster = state.monsters[id];
    if (!monster) throw new Error("戰況缺少守門者");
    if (monster.aimedAttack?.phase === "windup") {
      startedBeam = monster.aimedAttack.type === "beam";
      break;
    }
    const velocity = huntMonsterVelocity(
      sunkenTemple,
      monster,
      { active: true, body: { center, halfWidth, halfHeight } },
      player,
      dt / 1000,
    );
    center = { x: center.x + (velocity.x * dt) / 1000, y: center.y + (velocity.y * dt) / 1000 };
    const overlapsPillar =
      center.x + halfWidth > 608 &&
      center.x - halfWidth < 672 &&
      center.y + halfHeight > 198 &&
      center.y - halfHeight < 262;
    expect(overlapsPillar).toBe(false);
  }
  expect(startedBeam).toBe(true);
  expect(center.x).toBeLessThan(770);
});

test("角色停在門口內側時，守門者停在角色位置而不會跨界折返", () => {
  const character = createCharacter();
  let state = createHunt(character, sunkenTemple);
  const gatekeeper = state.monsters.find(({ kind }) => kind.id === templeGatekeeper.id);
  if (!gatekeeper) throw new Error("神殿缺少守門者");
  const { id } = gatekeeper;
  const rng = { next: () => 0.5 };
  const player = { x: 800, y: 399.9 };
  const stepSeconds = 1 / 60;
  let center = gatekeeper.spawnPosition;

  for (let frame = 0; frame < 360; frame += 1) {
    state = advanceHunt(
      state,
      stepSeconds * 1000,
      { character, positions: { player, monsters: { [id]: center } }, intent: {} },
      rng,
    ).state;
    const monster = state.monsters[id];
    if (!monster) throw new Error("戰況缺少守門者");
    expect(monster.returnTarget).toBeUndefined();
    const velocity = huntMonsterVelocity(
      sunkenTemple,
      monster,
      { active: true, body: { center, halfWidth: 11, halfHeight: 9 } },
      player,
      stepSeconds,
    );
    center = { x: center.x + velocity.x * stepSeconds, y: center.y + velocity.y * stepSeconds };
  }
  expect(center).toEqual(player);
});
