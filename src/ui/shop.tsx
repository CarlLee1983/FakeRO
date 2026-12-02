import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ConfirmationOutcome, GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { TransactionDialog } from "./transaction-dialog";

interface ShopProps {
  details: TownDetails;
  session: GameSession;
  saveWarning: string | null;
}

type PendingShopTransaction = {
  trigger: HTMLButtonElement;
} & (
  | { type: "buy-red-potion"; item: TownDetails["redPotion"] }
  | { type: "sell-item"; item: TownDetails["materials"][number] }
);

export function describeShopOutcome(
  outcome: ConfirmationOutcome,
  success: string,
  quantity: number,
): string {
  switch (outcome.type) {
    case "bought-red-potion":
    case "sold-material":
      return success;
    case "insufficient-money":
      return `還差 ${outcome.missing} 金。`;
    case "missing-material":
      return "背包沒有這項素材。";
    case "not-for-sale":
      return "商店只收購素材。";
    case "potion-capacity":
      return quantity === 1
        ? "紅藥數量已達上限。"
        : `紅藥數量會超出上限，最多可買 ${outcome.maximum} 瓶。`;
    case "money-capacity":
      return `金錢數量會超出上限，最多可賣 ${outcome.maximum} 個。`;
    default:
      return "目前無法在商店交易。";
  }
}

function ShopTransactionDialog({
  pending,
  session,
  saveWarning,
  onClose,
}: Pick<ShopProps, "session" | "saveWarning"> & {
  pending: PendingShopTransaction;
  onClose: () => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const { name, totalFor } = pending.item;
  const buying = pending.type === "buy-red-potion";
  const maximum = buying ? Math.max(1, pending.item.purchaseMaximum) : pending.item.count;
  const total = totalFor(quantity);
  const terms = buying
    ? `花 ${total} 金，買入 ${quantity} 瓶${name}。`
    : `賣出 ${quantity} 個${name}，獲得 ${total} 金，剩下 ${pending.item.count - quantity} 個。`;
  const success = buying
    ? `已買入 ${quantity} 瓶${name}，花費 ${total} 金。`
    : `已賣出 ${quantity} 個${name}，獲得 ${total} 金。`;

  return (
    <TransactionDialog
      title={`${buying ? "買" : "賣"}${name}`}
      trigger={pending.trigger}
      saveWarning={saveWarning}
      onClose={onClose}
      onConfirm={(id) =>
        describeShopOutcome(
          session.confirmTransaction(
            id,
            buying
              ? { type: pending.type, quantity }
              : { type: pending.type, itemId: pending.item.id, quantity },
          ),
          success,
          quantity,
        )
      }
      confirmationControls={
        <fieldset class="shop-quantity" aria-label="數量">
          <button type="button" onClick={() => setQuantity((current) => Math.max(1, current - 1))}>
            −
          </button>
          <span>{quantity}</span>
          <button
            type="button"
            onClick={() => setQuantity((current) => Math.min(maximum, current + 1))}
          >
            +
          </button>
          <button type="button" onClick={() => setQuantity(maximum)}>
            最大
          </button>
        </fieldset>
      }
    >
      <p aria-live="polite">{terms}</p>
    </TransactionDialog>
  );
}

export function Shop({ session, details, saveWarning }: ShopProps) {
  const { money, potions, redPotion, materials } = details;
  const heading = useRef<HTMLHeadingElement>(null);
  const [pending, setPending] = useState<PendingShopTransaction | null>(null);

  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <section class="town-panel" id="workbench-shop" aria-labelledby="shop-title">
      <h3 id="shop-title" ref={heading} tabIndex={-1}>
        商店
      </h3>
      <dl class="stats">
        <div>
          <dt>錢</dt>
          <dd>{money}</dd>
        </div>
        <div>
          <dt>紅藥</dt>
          <dd>{potions}</dd>
        </div>
      </dl>
      <ul class="shop-list" aria-label="買入">
        <li>
          <span>
            {redPotion.name} · {redPotion.purchasePrice} 金／瓶
          </span>
          <button
            type="button"
            onClick={({ currentTarget }) =>
              setPending({
                type: "buy-red-potion",
                item: redPotion,
                trigger: currentTarget,
              })
            }
          >
            買{redPotion.name}
          </button>
        </li>
      </ul>
      <p>商店只收購素材，裝備、卡片與消耗品無法出售。</p>
      <ul class="shop-list" aria-label="賣出">
        {materials
          .filter(({ count }) => count > 0)
          .map((material) => (
            <li key={material.id}>
              <span>
                {material.name} · {material.salePrice} 金／個 · 持有 {material.count}
              </span>
              <button
                type="button"
                onClick={({ currentTarget }) =>
                  setPending({
                    type: "sell-item",
                    item: material,
                    trigger: currentTarget,
                  })
                }
              >
                賣{material.name}
              </button>
            </li>
          ))}
      </ul>
      {pending && (
        <ShopTransactionDialog
          pending={pending}
          session={session}
          saveWarning={saveWarning}
          onClose={() => {
            setPending(null);
            if (!pending.trigger.isConnected) heading.current?.focus();
          }}
        />
      )}
    </section>
  );
}
