import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import { firstAidRequiredKills } from "../domain/character-progression";
import { redPotion } from "../domain/items";
import {
  firstAidRequiredPotions,
  ironGuardTrainerId,
  isEligibleForIronGuardTrial,
  medicId,
} from "../domain/quests";
import type { GameSession } from "../session/game-session";

export const townNpcs = {
  shop: "商店",
  smith: "鐵匠",
  medic: "醫護",
  instructor: "鐵衛教官",
  savePoint: "存點 NPC",
} as const;

export type TownNpc = keyof typeof townNpcs;
type Service = "shop" | "smith";

interface DialogueLine {
  readonly greeting: string;
  readonly explanation: string;
  readonly action?: { label: string; run: () => string | undefined };
}

function medicDialogue(character: Character, session: GameSession): DialogueLine {
  const { firstAid } = character.quests;
  const greeting = "出門狩獵前，來學一招能替自己療傷的急救吧。";
  if (firstAid.status === "not-started") {
    return {
      greeting,
      explanation: `請親手擊倒 ${firstAidRequiredKills} 隻草鼠，再帶 ${firstAidRequiredPotions} 瓶紅藥回來。我會教你急救。`,
      action: {
        label: "接受任務",
        run: () =>
          session.acceptFirstAid(medicId) === "accepted"
            ? "已接受急救任務。可以在任務日誌查看進度。"
            : "目前無法接受急救任務。",
      },
    };
  }
  if (firstAid.status === "completed") {
    return {
      greeting: "歡迎回來，你已經學會急救。",
      explanation: "在獵場開啟技能視窗，就能使用急救為自己療傷。",
    };
  }
  if (firstAid.step === "defeat-grass-rats") {
    return {
      greeting: "草鼠狩獵得如何？",
      explanation: `擊倒草鼠 ${firstAid.kills} / ${firstAidRequiredKills}。達標後再帶 ${firstAidRequiredPotions} 瓶紅藥回來。`,
    };
  }
  return {
    greeting: "做得好，草鼠的數量夠了。",
    explanation: `請繳交 ${firstAidRequiredPotions} 瓶紅藥，我會教你急救。`,
    action: {
      label: "繳交紅藥",
      run: () => {
        const outcome = session.turnInFirstAid(medicId, redPotion.id);
        if (outcome === "completed") return "已習得急救。可以在技能視窗使用。";
        if (outcome === "insufficient-items") return "背包裡沒有紅藥。";
        return "目前無法繳交紅藥。";
      },
    },
  };
}

function instructorDialogue(character: Character, session: GameSession): DialogueLine {
  const progress = character.quests.ironGuardTrial;
  if (progress.status === "completed") {
    return {
      greeting: "歡迎回來，鐵衛。",
      explanation: "你已通過鐵衛試煉。",
    };
  }
  const greeting = "想成為鐵衛，就得先證明你已做好準備。";
  if (!isEligibleForIronGuardTrial(character)) {
    return {
      greeting,
      explanation: "初心者需要達到 Job 10，並將基本技能學到 9 級，才能接受轉職試煉。",
    };
  }
  const explanation = "入場後限時 5 分鐘。擊倒兩段擋路的怪物，再走到終點。失敗後可回來免費重試。";
  if (progress.status === "in-progress") {
    return {
      greeting: "準備好進入鐵衛試煉了嗎？",
      explanation,
      action: {
        label: "進入試煉",
        run: () =>
          session.startIronGuardTrial(ironGuardTrainerId) === "entered"
            ? undefined
            : "目前無法進入鐵衛試煉。",
      },
    };
  }
  return {
    greeting,
    explanation,
    action: {
      label: "接受試煉",
      run: () =>
        session.acceptIronGuardTrial(ironGuardTrainerId) === "accepted"
          ? "已接受鐵衛試煉。準備好後再來找我入場。"
          : "目前無法接受鐵衛試煉。",
    },
  };
}

function conversation(
  npc: TownNpc,
  character: Character,
  session: GameSession,
  onService: (service: Service) => undefined,
): DialogueLine {
  switch (npc) {
    case "medic":
      return medicDialogue(character, session);
    case "shop":
      return {
        greeting: "歡迎光臨。出發前要補給嗎？",
        explanation: "這裡販售裝備和紅藥，也收購狩獵帶回來的素材。",
        action: { label: "查看商品", run: () => onService("shop") },
      };
    case "smith":
      return {
        greeting: "把裝備帶過來，我幫你看看。",
        explanation: "在裝備工作桌選好裝備，就能精煉、插卡或拔卡。",
        action: { label: "開啟裝備工作桌", run: () => onService("smith") },
      };
    case "instructor":
      return instructorDialogue(character, session);
    case "savePoint":
      return {
        greeting: "倒下後，你可以回到登記的存點復活。",
        explanation: "要免費把風車鎮設為存點嗎？",
        action: {
          label: "設定存點",
          run: () => {
            const outcome = session.setSavePoint();
            if (outcome === "saved") return "風車鎮已設為存點。";
            if (outcome === "save-failed") return "風車鎮存點未能儲存。";
            return "目前無法設定存點。";
          },
        },
      };
  }
}

export function TownDialogue({
  npc,
  character,
  session,
  trigger,
  onClose,
  onService,
  saveWarning,
}: {
  npc: TownNpc;
  character: Character;
  session: GameSession;
  trigger: HTMLButtonElement;
  onClose: () => void;
  onService: (service: Service) => void;
  saveWarning: string | null;
}) {
  const titleId = useId();
  const pageTextId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const leave = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState<1 | 2>(1);
  const [result, setResult] = useState<string>();
  const { greeting, explanation, action } = conversation(npc, character, session, (service) => {
    dialog.current?.close();
    onService(service);
  });
  const confirm = page === 2 && result === undefined && action;

  useLayoutEffect(() => {
    trigger.focus();
    dialog.current?.showModal();
  }, [trigger]);
  useLayoutEffect(() => {
    if (page === 1) next.current?.focus();
    else leave.current?.focus();
  }, [page, result]);

  const close = (event: Event) => {
    event.preventDefault();
    dialog.current?.close();
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      class="transaction-dialog town-dialogue"
      aria-labelledby={titleId}
      aria-describedby={result === undefined ? pageTextId : undefined}
      onCancel={close}
    >
      <h1 id={titleId}>{townNpcs[npc]}</h1>
      <p id={pageTextId} aria-live="polite" hidden={result !== undefined}>
        {page === 1 ? greeting : explanation}
      </p>
      <div role="status">{result}</div>
      {saveWarning && <p role="alert">{saveWarning}</p>}
      <form class="transaction-actions" method="dialog" onSubmit={close}>
        <button ref={leave} type="submit">
          離開
        </button>
        {page === 1 && (
          <button ref={next} type="button" onClick={() => setPage(2)}>
            下一頁
          </button>
        )}
        {confirm && (
          <button
            type="button"
            onClick={() => {
              const message = confirm.run();
              if (message !== undefined) setResult(message);
            }}
          >
            {confirm.label}
          </button>
        )}
      </form>
    </dialog>
  );
}
