import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import { countPotion } from "../domain/inventory";
import { materialCatalog, redPotion } from "../domain/items";
import type { TownTransaction } from "../domain/town-transaction";
import type { ConfirmationOutcome, GameSession } from "../session/game-session";
import { TransactionDialog } from "./transaction-dialog";

interface ShopProps {
  character: Character;
  session: GameSession;
  saveWarning: string | null;
}

interface PendingShopTransaction {
  title: string;
  terms: string;
  success: string;
  transaction: TownTransaction;
  trigger: HTMLButtonElement;
}

function describeOutcome(outcome: ConfirmationOutcome, success: string): string {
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
      return "紅藥數量已達上限。";
    case "money-capacity":
      return "金錢數量已達上限。";
    default:
      return "目前無法在商店交易。";
  }
}

export function Shop({ session, character, saveWarning }: ShopProps) {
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
          <dd>{character.money}</dd>
        </div>
        <div>
          <dt>紅藥</dt>
          <dd>{countPotion(character.inventory)}</dd>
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
                title: `買${redPotion.name}`,
                terms: `花 ${redPotion.purchasePrice} 金，買入 1 瓶${redPotion.name}。`,
                success: `已買入 1 瓶${redPotion.name}。`,
                transaction: { type: "buy-red-potion" },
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
        {materialCatalog.map(({ id, name, salePrice }) => (
          <li key={id}>
            <span>
              {name} · {salePrice} 金／個 · 持有 {character.inventory.materials[id] ?? 0}
            </span>
            <button
              type="button"
              onClick={({ currentTarget }) =>
                setPending({
                  title: `賣${name}`,
                  terms: `賣出 1 個${name}，獲得 ${salePrice} 金。`,
                  success: `已賣出 1 個${name}。`,
                  transaction: { type: "sell-item", itemId: id },
                  trigger: currentTarget,
                })
              }
            >
              賣{name}
            </button>
          </li>
        ))}
      </ul>
      {pending && (
        <TransactionDialog
          title={pending.title}
          trigger={pending.trigger}
          saveWarning={saveWarning}
          onClose={() => setPending(null)}
          onConfirm={(id) =>
            describeOutcome(session.confirmTransaction(id, pending.transaction), pending.success)
          }
        >
          <p>{pending.terms}</p>
        </TransactionDialog>
      )}
    </section>
  );
}
