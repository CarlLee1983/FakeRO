import { useId, useState } from "preact/hooks";
import { unsocketCardFee } from "../domain/town-transaction";
import type { ConfirmationOutcome, GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { TransactionDialog } from "./transaction-dialog";

type Equipment = TownDetails["workbench"]["equipment"][number];

function describeRemoval(outcome: ConfirmationOutcome, cardName: string): string {
  switch (outcome.type) {
    case "unsocketed-card":
      return `已拔回${cardName}，花費 ${unsocketCardFee} 金。`;
    case "insufficient-money":
      return `還差 ${outcome.missing} 金。`;
    case "missing-equipment":
      return "找不到這件裝備。";
    case "missing-socket":
      return "這件裝備沒有指定的洞。";
    case "empty-socket":
      return "這個洞沒有卡片。";
    case "changed-socket":
      return "洞內卡片已變更，請重新查看費用與卡片。";
    case "card-capacity":
      return "背包中的卡片數量已達上限。";
    default:
      return "目前無法拔卡。";
  }
}

export function UnsocketCard({
  item,
  equipmentLabel,
  session,
  saveWarning,
}: {
  item: Equipment;
  equipmentLabel: string;
  session: GameSession;
  saveWarning: string | null;
}) {
  const actionId = useId();
  const [pending, setPending] = useState<{
    card: NonNullable<Equipment["sockets"][number]>;
    equipmentLabel: string;
    socketIndex: number;
    trigger: HTMLButtonElement;
  }>();

  return (
    <>
      {item.sockets.map((card, socketIndex) => {
        const reasonId = `${actionId}-${socketIndex}`;
        return (
          <div class="workbench-actions" key={reasonId}>
            <button
              type="button"
              aria-describedby={card ? undefined : reasonId}
              aria-disabled={card ? undefined : true}
              onClick={({ currentTarget }) => {
                if (card) setPending({ card, equipmentLabel, socketIndex, trigger: currentTarget });
              }}
            >
              拔卡
              {item.sockets.length > 1 && `（第 ${socketIndex + 1} 洞）`}
            </button>
            {!card && <span id={reasonId}>這個洞沒有卡片。</span>}
          </div>
        );
      })}
      {pending && (
        <TransactionDialog
          title={`拔出${pending.card.name}`}
          trigger={pending.trigger}
          saveWarning={saveWarning}
          onClose={() => setPending(undefined)}
          onConfirm={(id) =>
            describeRemoval(
              session.confirmTransaction(id, {
                type: "unsocket-card",
                equipmentId: item.id,
                socketIndex: pending.socketIndex,
                cardId: pending.card.id,
              }),
              pending.card.name,
            )
          }
        >
          <p>
            {pending.equipmentLabel} · 第 {pending.socketIndex + 1} 洞
          </p>
          <p>費用 {unsocketCardFee} 金</p>
        </TransactionDialog>
      )}
    </>
  );
}
