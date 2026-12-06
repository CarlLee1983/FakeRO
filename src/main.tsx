import { render } from "preact";
import { startApp } from "./bootstrap";
import { createCharacterRoster } from "./session/character-roster";
import { GameSession } from "./session/game-session";
import { rngForSeed } from "./session/session-rng";
import { type CharacterIdentity, createCharacterSlots } from "./storage/character-slots";
import { CharacterSelection } from "./ui/character-selection";
import "./ui/style.css";

const root = document.getElementById("game-shell");
if (!root) {
  throw new Error("找不到遊戲容器");
}

const getStorage = () => window.localStorage;
const slots = createCharacterSlots(getStorage);
const params = new URLSearchParams(window.location.search);
const sessionRng = () => rngForSeed(params.get("seed"));

function showRoster(host: HTMLElement) {
  render(
    <CharacterSelection
      roster={createCharacterRoster(slots)}
      onEnter={(identity) => enterCharacter(host, identity)}
      onPlayWithoutSaving={() => playWithoutSaving(host)}
    />,
    host,
  );
}

async function enterCharacter(host: HTMLElement, identity: CharacterIdentity) {
  const result = await slots.withCharacter(identity, async ({ save, playtest }) => {
    let retryLastPlayed: (() => void) | undefined;
    const session = new GameSession(
      {
        ...save,
        write(character, downed) {
          const written = save.write(character, downed);
          if (written) retryLastPlayed?.();
          return written;
        },
      },
      sessionRng(),
      params.has("playtest") ? { storage: playtest, now: () => performance.now() } : undefined,
    );
    const recordEntry = () => {
      if (session.getSnapshot().loadProblem) return;
      const previous = slots.lastPlayed();
      if (!slots.setLastPlayed(identity)) {
        retryLastPlayed = () => {
          if (slots.lastPlayed() !== previous || slots.setLastPlayed(identity)) {
            retryLastPlayed = undefined;
          }
        };
      }
      stopWatching();
    };
    const stopWatching = session.subscribe(recordEntry);
    recordEntry();

    // Keep the lock until the game's last save and teardown have completed.
    await new Promise<void>((release) => {
      const stop = startApp(host, session, undefined, () => {
        stopWatching();
        retryLastPlayed?.();
        stop();
        release();
      });
    });
  });

  if (result.status === "opened") {
    showRoster(host);
    return;
  }
  return {
    busy: "此角色正在另一個分頁使用。",
    missing: "此角色已不在原欄位，請重新選擇。",
    "read-failed": "無法讀取角色，請再試一次。",
  }[result.status];
}

function playWithoutSaving(host: HTMLElement) {
  const session = new GameSession(
    { load: () => ({ status: "read-failed" }), write: () => false },
    sessionRng(),
  );
  session.dispatch({ type: "play-without-saving" });
  startApp(host, session);
}

root.replaceChildren();
if (navigator.locks) {
  showRoster(root);
} else {
  render(
    <section class="character-selection" aria-labelledby="character-storage-unavailable">
      <div class="character-selection-panel">
        <h1 id="character-storage-unavailable">此環境無法儲存角色</h1>
        <p>
          {window.isSecureContext
            ? "目前的瀏覽器無法保護跨分頁存檔。請用支援 Web Locks 的瀏覽器開啟遊戲。"
            : "請以 HTTPS 網址開啟遊戲。在執行開發伺服器的電腦上也可用 localhost。"}
        </p>
        <div class="character-selection-actions">
          <button type="button" onClick={() => playWithoutSaving(root)}>
            不存檔遊玩
          </button>
        </div>
      </div>
    </section>,
    root,
  );
}
