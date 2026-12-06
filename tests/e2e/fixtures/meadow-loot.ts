import { startApp } from "../../../src/bootstrap";
import { beeStinger } from "../../../src/domain/items";
import { meadow, thornBee } from "../../../src/domain/meadow";
import { abandonedMine } from "../../../src/domain/mine";
import { GameSession } from "../../../src/session/game-session";
import { rngForSeed } from "../../../src/session/session-rng";
import { createCharacterSave } from "../../../src/storage/character-save";

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到遊戲容器");
const query = new URLSearchParams(window.location.search);
const rng = rngForSeed(query.get("seed"));
const lastSwingRolls: number[] = [];
const session: GameSession = new GameSession(
  createCharacterSave(() => window.gameplayStorage),
  {
    next() {
      // Keep the loot encounter predictable and independent of the seeded Mine charge.
      if (session.getSnapshot().map === meadow.id) return 0.5;
      const seeded = rng.next();
      return lastSwingRolls.shift() ?? seeded;
    },
  },
);
if (query.has("final-charge-hit")) {
  root.addEventListener(
    "pointerdown",
    (event) => {
      if (
        event.button !== 0 ||
        !(event.target instanceof HTMLCanvasElement) ||
        session.getSnapshot().map !== abandonedMine.id
      ) {
        return;
      }
      const frame = window.__huntProbe?.();
      const beetle = frame?.monsters.find(({ id }) => id === 0);
      if (!frame || frame.healthRatio > 12 / 101 || beetle?.windup?.kind !== "charge") return;

      const canvas = event.target;
      const bounds = canvas.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width) * canvas.width;
      const y = ((event.clientY - bounds.top) / bounds.height) * canvas.height;
      if (Math.hypot(x - beetle.canvas.x, y - beetle.canvas.y) > 5) return;

      // Make the last swing a normal hit with the lowest weapon damage, preserving the charge.
      lastSwingRolls.push(0.5, 0.25, 0);
    },
    { capture: true, once: false },
  );
}

startApp(root, session, {
  roll: (monster, item) => (monster.kind.id === thornBee.id && item.id === beeStinger.id ? 0 : 1),
});
