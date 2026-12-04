import Phaser from "phaser";
import type { Rectangle } from "../domain/hunting-ground";

export function drawMeadowReturnMarker(
  { add }: Pick<Phaser.Scene, "add">,
  entrance: Rectangle,
): Phaser.GameObjects.Text {
  // Keep the seal inside the safe area and west of the usual arrival point.
  const x = entrance.x + entrance.width / 4;
  const y = entrance.y + entrance.height / 2;
  const seal = add.graphics({ x, y }).setDepth(0.25);
  seal.fillStyle(0x243429, 0.48).fillEllipse(0, 5, 94, 54);
  seal.fillStyle(0x374940).fillEllipse(0, 0, 92, 52);
  seal.lineStyle(2, 0xcdb589).strokeEllipse(0, 0, 85, 46);
  seal.fillStyle(0x123b38).fillEllipse(0, 0, 76, 39);
  seal.lineStyle(2, 0x6fddba).strokeEllipse(0, 0, 76, 39);

  for (const [dx, dy] of [
    [-34, 0],
    [34, 0],
    [0, -17],
    [0, 17],
  ] as const) {
    seal.fillStyle(0xffe3a3).fillCircle(dx, dy, 2.5);
  }

  // Four windmill sails viewed on the same foreshortened plane as the seal.
  const sail = [
    [2, -3],
    [7, -19],
    [16, -19],
    [10, -8],
  ] as const;
  seal.fillStyle(0xb0f4d9);
  for (let turn = 0; turn < 4; turn += 1) {
    const vertices = sail.map(([dx, dy]) => {
      const rotated = new Phaser.Math.Vector2(dx, dy).rotate(turn * (Math.PI / 2));
      rotated.y *= 0.625;
      return rotated;
    });
    seal.fillPoints(vertices, true);
  }
  seal.fillStyle(0xffe3a3).fillCircle(0, 0, 3);

  return add
    .text(x, y - 38, "風車鎮", {
      fontFamily: "sans-serif",
      fontSize: "22px",
      fontStyle: "bold",
      color: "#fff1cf",
      backgroundColor: "#1b2622",
      padding: { x: 12, y: 6 },
      fixedWidth: 96,
      align: "center",
    })
    .setOrigin(0.5, 1)
    .setDepth(1499);
}
