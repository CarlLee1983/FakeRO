import type Phaser from "phaser";
import type { Rectangle } from "../domain/hunting-ground";
import {
  ironGuardTrialFinish,
  ironGuardTrialFinishStage,
  ironGuardTrialGates,
} from "../domain/iron-guard-trial";

function drawBarrier(scene: Phaser.Scene, { x, y, width, height }: Rectangle) {
  const barrier = scene.add.graphics().setDepth(y + height);
  barrier.fillStyle(0x69472f).fillRect(x, y, width, height);
  barrier.lineStyle(2, 0xd4ac74).strokeRect(x + 2, y + 2, width - 4, height - 4);
  return barrier;
}

export function drawIronGuardTrial(
  scene: Phaser.Scene,
  player: Phaser.Types.Physics.Arcade.ImageWithDynamicBody,
  monsters: Phaser.Physics.Arcade.Group,
  obstacles: readonly Rectangle[],
) {
  for (const obstacle of obstacles) drawBarrier(scene, obstacle);

  const { x, y, width, height } = ironGuardTrialFinish;
  const finish = scene.add.graphics().setDepth(0.25);
  const label = scene.add
    .text(x + width / 2, y + height / 2, "試煉終點", {
      fontFamily: "sans-serif",
      fontSize: "18px",
      fontStyle: "bold",
      color: "#fff1cf",
      backgroundColor: "#263d32",
      padding: { x: 7, y: 3 },
    })
    .setOrigin(0.5)
    .setDepth(1499);

  const gates = ironGuardTrialGates.map((gate) => {
    const barrier = drawBarrier(scene, gate);
    const wall = scene.physics.add.staticBody(gate.x, gate.y, gate.width, gate.height);
    scene.physics.add.collider(player, wall);
    scene.physics.add.collider(monsters, wall);
    return { barrier, wall };
  });

  let stage = 0;
  const setStage = (next: number) => {
    if (next === stage) return false;
    stage = next;
    for (const [index, { barrier, wall }] of gates.entries()) {
      const closed = stage <= index + 1;
      barrier.setVisible(closed);
      wall.enable = closed;
    }
    const ready = stage === ironGuardTrialFinishStage;
    finish.clear();
    finish.fillStyle(ready ? 0x305c4c : 0x374940, 0.92).fillRoundedRect(x, y, width, height, 10);
    finish.lineStyle(3, ready ? 0xffdc8c : 0xa9b2a1).strokeRoundedRect(x, y, width, height, 10);
    label.setColor(ready ? "#ffdc8c" : "#fff1cf");
    return true;
  };
  setStage(1);
  return { setStage };
}
