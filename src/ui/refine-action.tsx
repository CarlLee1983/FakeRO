import { useState } from "preact/hooks";
import { refinementSteps } from "../domain/town-transaction";
import type { ConfirmationOutcome, GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { TransactionDialog } from "./transaction-dialog";

type Equipment = TownDetails["workbench"]["equipment"][number];

function describeOutcome(outcome: ConfirmationOutcome, target: string): string {
  switch (outcome.type) {
    case "refined":
      return `${target} 升至 +${outcome.refine}。`;
    case "refine-no-upgrade":
      return `${target} 未升階，維持 +${outcome.refine}。`;
    case "insufficient-money":
      return `還差 ${outcome.missing} 金。`;
    case "insufficient-ore":
      return `還差 ${outcome.missing} 礦石。`;
    case "refine-cap":
      return `${target} 已達精煉上限。`;
    case "refine-quote-changed":
      return "裝備或精煉值已變更，請重新選擇並預覽。";
    default:
      return "目前無法精煉。";
  }
}

export function RefineAction({
  item,
  session,
  saveWarning,
}: {
  item: Equipment;
  session: GameSession;
  saveWarning: string | null;
}) {
  const [pending, setPending] = useState<{ item: Equipment; trigger: HTMLButtonElement }>();
  const step = pending && refinementSteps[pending.item.refine];
  return (
    <>
      <button
        type="button"
        onClick={({ currentTarget }) => setPending({ item, trigger: currentTarget })}
      >
        精煉 +{item.refine} {item.name} #{item.id}
      </button>
      {pending && (
        <TransactionDialog
          title={`精煉 +${pending.item.refine} ${pending.item.name} #${pending.item.id}`}
          trigger={pending.trigger}
          saveWarning={saveWarning}
          onClose={() => setPending(undefined)}
          onConfirm={(id) =>
            describeOutcome(
              session.confirmTransaction(id, {
                type: "refine",
                equipmentId: pending.item.id,
                from: pending.item.refine,
              }),
              `${pending.item.name} #${pending.item.id}`,
            )
          }
        >
          {step ? (
            <>
              <p>
                +{pending.item.refine} → +{step.to}，成功率 {step.chance * 100}%
              </p>
              <p>
                花 {step.ores} 礦石、{step.money} 金。即使未升階也會支付費用。
              </p>
              <p>
                未升階時保留同一件裝備、+{pending.item.refine} 精煉和原有洞內卡片 （
                {pending.item.sockets.map((card) => card?.name ?? "空洞").join("、") || "無洞"}）。
              </p>
            </>
          ) : (
            <p>已達精煉上限。</p>
          )}
        </TransactionDialog>
      )}
    </>
  );
}
