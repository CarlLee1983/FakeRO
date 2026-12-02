import { useId, useState } from "preact/hooks";
import { codexItemKey } from "../session/codex";
import type { ConfirmationOutcome, GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { ItemSource, type ShowItemSource } from "./codex";
import { TransactionDialog } from "./transaction-dialog";

type WorkbenchDetails = TownDetails["workbench"];
type Equipment = WorkbenchDetails["equipment"][number];
type Card = Equipment["sockets"][number]["options"][number];

function describeInsertion(outcome: ConfirmationOutcome, cardName: string): string {
  switch (outcome.type) {
    case "inserted-card":
      return `已插入${cardName}。`;
    case "missing-equipment":
      return "找不到這件裝備。";
    case "missing-card":
      return `背包沒有${cardName}。`;
    case "incompatible-card":
      return "卡片的適用部位與裝備不符。";
    case "missing-socket":
      return "這件裝備沒有指定的洞。";
    case "occupied-socket":
      return "這個洞已有卡片。";
    default:
      return "目前無法插卡。";
  }
}

export function InsertCard({
  item,
  onLookup,
  equipmentLabel,
  session,
  saveWarning,
}: {
  item: Equipment;
  onLookup: ShowItemSource;
  equipmentLabel: string;
  session: GameSession;
  saveWarning: string | null;
}) {
  const actionId = useId();
  const [pending, setPending] = useState<{
    card: Card;
    socketIndex: number;
    trigger: HTMLButtonElement;
  }>();

  if (item.sockets.length === 0) return <p>這件裝備沒有洞。</p>;

  return (
    <>
      {item.sockets.map(({ card: inserted, options }, socketIndex) =>
        options.map((card) => {
          const reason =
            card.issue === "wrong-slot"
              ? `${card.name}只能插在${card.slotName}上。`
              : card.issue === "occupied"
                ? `這個洞已有${inserted?.name}。`
                : card.issue === "missing"
                  ? `背包沒有${card.name}。`
                  : undefined;
          const reasonId = `${actionId}-${socketIndex}-${card.id}`;
          return (
            <div class="workbench-actions" key={reasonId}>
              <button
                type="button"
                aria-describedby={reason ? reasonId : undefined}
                aria-disabled={reason ? true : undefined}
                onClick={({ currentTarget }) => {
                  if (!reason) setPending({ card, socketIndex, trigger: currentTarget });
                }}
              >
                插入{card.name}
                {item.sockets.length > 1 && `至第 ${socketIndex + 1} 洞`}
              </button>
              <ItemSource
                name={card.name}
                itemKey={codexItemKey("card", card.id)}
                onLookup={onLookup}
              />
              {reason && <span id={reasonId}>{reason}</span>}
            </div>
          );
        }),
      )}
      {pending && (
        <TransactionDialog
          title={`插入${pending.card.name}`}
          trigger={pending.trigger}
          saveWarning={saveWarning}
          onClose={() => setPending(undefined)}
          onConfirm={(id) =>
            describeInsertion(
              session.confirmTransaction(id, {
                type: "insert-card",
                equipmentId: item.id,
                socketIndex: pending.socketIndex,
                cardId: pending.card.id,
              }),
              pending.card.name,
            )
          }
        >
          <p>
            {equipmentLabel} · 第 {pending.socketIndex + 1} 洞
          </p>
          <p>費用 免費</p>
        </TransactionDialog>
      )}
    </>
  );
}
