import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  buyOffer,
  cardIds,
  cardOffer,
  cards,
  characterStats,
  type Equipment,
  equipmentLabel,
  equipmentSlot,
  itemStats,
  materialIds,
  materials,
  type Offer,
  refineOffer,
  sellOffer,
  slotNames,
  slots,
  useTownDemo,
} from "./model";
import "./stations.css";

export { useTownDemo };
export type TownSection = "bag" | "character" | "shop" | "smith";
export type TownDemo = ReturnType<typeof useTownDemo>;

export function ResourceStrip({ demo }: { demo: TownDemo }) {
  const { state } = demo;
  return (
    <ul class="town-station-resources" aria-label="持有資源">
      <li>
        <b>{state.gold}</b> 金
      </li>
      <li>
        礦石 <b>{state.materials.ore}</b>
      </li>
      <li>
        紅藥 <b>{state.potions}</b>
      </li>
    </ul>
  );
}

function equippedNow(demo: TownDemo, item: Equipment) {
  return demo.state.equipped[equipmentSlot(item)] === item.id;
}

export function EquipmentPicker({ demo }: { demo: TownDemo }) {
  return (
    <fieldset class="town-station-stack town-station-picker" aria-label="選擇裝備">
      {Object.values(demo.state.equipment).map((item) => (
        <button
          type="button"
          class="town-station-row town-station-equipment"
          aria-pressed={item.id === demo.selectedId}
          key={item.id}
          onClick={() => demo.select(item.id)}
        >
          <span>
            <strong>{equipmentLabel(item)}</strong>
            <small>
              {slotNames[equipmentSlot(item)]} · {item.holes.length} 洞
            </small>
          </span>
          <span class="town-station-badge">{equippedNow(demo, item) ? "穿戴中" : "背包"}</span>
        </button>
      ))}
    </fieldset>
  );
}

function EquipmentDetails({ item }: { item: Equipment | undefined }) {
  if (!item) return <p class="town-station-muted">此部位未穿戴裝備</p>;
  const { attack, defense } = itemStats(item);
  return (
    <dl class="town-station-details">
      <div>
        <dt>攻擊</dt>
        <dd>+{attack}</dd>
      </div>
      <div>
        <dt>防禦</dt>
        <dd>+{defense}</dd>
      </div>
      <div>
        <dt>精煉</dt>
        <dd>+{item.refine}</dd>
      </div>
      <div>
        <dt>洞數</dt>
        <dd>{item.holes.length}</dd>
      </div>
      <div class="town-station-detail-cards">
        <dt>洞內卡片</dt>
        <dd>
          {item.holes.length === 0
            ? "無洞"
            : item.holes.map((card, index) => (
                <span key={index}>
                  <strong>{card ? cards[card].name : "空洞"}</strong>
                  {card && <small>{cards[card].effect}</small>}
                </span>
              ))}
        </dd>
      </div>
    </dl>
  );
}

function BagPanel({ demo, navigate, externalPicker }: PanelProps) {
  return (
    <div class="town-station-stack">
      {!externalPicker && <EquipmentPicker demo={demo} />}
      <section class="town-station-card" aria-label="選中裝備詳情">
        <h3>{equipmentLabel(demo.selected)}</h3>
        <EquipmentDetails item={demo.selected} />
        <div class="town-station-buttons">
          <button type="button" class="town-station-action" onClick={() => navigate("character")}>
            比較換裝
          </button>
          <button type="button" class="town-station-action" onClick={() => navigate("smith")}>
            前往鐵匠
          </button>
        </div>
      </section>
      <section class="town-station-card">
        <h3>素材與消耗品</h3>
        <ul class="town-station-stacks">
          {materialIds.map((id) => (
            <li key={id}>
              <span>{materials[id].name}</span> <b>×{demo.state.materials[id]}</b>
            </li>
          ))}
          <li>
            <span>紅藥</span> <b>×{demo.state.potions}</b>
          </li>
        </ul>
      </section>
      <section class="town-station-card">
        <h3>未插入的卡片</h3>
        <ul class="town-station-stacks town-station-card-stacks">
          {cardIds.map((id) => (
            <li key={id}>
              <span>
                <strong>{cards[id].name}</strong>
                <small>
                  {slotNames[cards[id].slot]} · {cards[id].effect}
                </small>
              </span>
              <b>×{demo.state.cards[id]}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function CharacterPanel({ demo, navigate, externalPicker }: PanelProps) {
  const { state, selected } = demo;
  const slot = equipmentSlot(selected);
  const active = equippedNow(demo, selected);
  const wornId = state.equipped[slot];
  const worn = wornId ? state.equipment[wornId] : undefined;
  const before = characterStats(state.equipped, state.equipment);
  const after = characterStats({ ...state.equipped, [slot]: selected.id }, state.equipment);
  const [lastEquipped, setLastEquipped] = useState<Equipment["id"] | null>(null);

  return (
    <div class="town-station-stack">
      <ul class="town-station-worn" aria-label="目前穿戴">
        {slots.map((wornSlot) => {
          const id = state.equipped[wornSlot];
          const item = id ? state.equipment[id] : undefined;
          return (
            <li key={wornSlot}>
              <span>{slotNames[wornSlot]}</span>{" "}
              <strong>{item ? equipmentLabel(item) : "未穿戴"}</strong>
            </li>
          );
        })}
      </ul>
      {!externalPicker && <EquipmentPicker demo={demo} />}
      <section class="town-station-card">
        <h3>
          角色攻防
          <span class="town-station-muted">Base 等級 1</span>
          <span class="town-station-muted">目前 → 換裝後</span>
        </h3>
        <dl class="town-station-stat-change">
          <div>
            <dt>攻擊</dt>
            <dd>
              {before.attack} <span aria-hidden="true">→</span> {after.attack}
            </dd>
          </div>
          <div>
            <dt>防禦</dt>
            <dd>
              {before.defense} <span aria-hidden="true">→</span> {after.defense}
            </dd>
          </div>
        </dl>
        <section class="town-station-comparison" aria-label={`${slotNames[slot]}比較`}>
          <section>
            <h4>目前穿戴</h4>
            <strong>{worn ? equipmentLabel(worn) : "未穿戴"}</strong>
            <EquipmentDetails item={worn} />
          </section>
          <section class="town-station-proposed">
            <h4>選中裝備</h4>
            <strong>{equipmentLabel(selected)}</strong>
            <EquipmentDetails item={selected} />
          </section>
        </section>
        <div class="town-station-buttons">
          <button
            type="button"
            class="town-station-action town-station-primary"
            aria-disabled={active}
            onClick={() => {
              if (active) return;
              demo.equip(selected);
              setLastEquipped(selected.id);
            }}
          >
            {active ? "已穿戴" : `穿上 ${equipmentLabel(selected)}`}
          </button>
          <button type="button" class="town-station-action" onClick={() => navigate("smith")}>
            加工此裝備
          </button>
        </div>
        <p class="town-station-feedback" role="status">
          {active && lastEquipped === selected.id ? `已穿上 ${equipmentLabel(selected)}。` : ""}
        </p>
      </section>
    </div>
  );
}

type PanelProps = {
  demo: TownDemo;
  navigate: (section: TownSection) => void;
  externalPicker: boolean;
};

type Review = { offer: Offer; snapshot: TownDemo["state"]; equipment?: string };
type TradeStage = { review: Review } | { result: string } | null;

function TradePanel({ kind, demo }: Pick<PanelProps, "demo"> & { kind: "shop" | "smith" }) {
  const [stage, setStage] = useState<TradeStage>(null);
  const pending = useRef<Review | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const detailId = useId();
  const { state, selected } = demo;

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    if (stage) {
      if (!modal.open) modal.showModal();
      heading.current?.focus();
    } else if (modal.open) {
      modal.close();
      const trigger = opener.current;
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
      else fallback.current?.focus();
      opener.current = null;
    }
  }, [stage]);

  function confirm(review: Review) {
    if (pending.current !== review) return;
    pending.current = null;
    setStage({ result: demo.settle(review.offer, review.snapshot) });
  }

  function close() {
    pending.current = null;
    setStage(null);
  }

  function offerButton(offer: Offer) {
    return (
      <button
        type="button"
        key={offer.action}
        class="town-station-action"
        disabled={Boolean(offer.unavailable)}
        onClick={(event) => {
          if (pending.current || dialog.current?.open) return;
          const review = {
            offer,
            snapshot: state,
            equipment: kind === "smith" ? equipmentLabel(selected) : undefined,
          };
          pending.current = review;
          opener.current = event.currentTarget;
          setStage({ review });
        }}
      >
        {offer.action}
      </button>
    );
  }

  const purchase = buyOffer(state);
  const upgrade = refineOffer(state, selected);
  const suitable = cardIds.find((card) => cards[card].slot === equipmentSlot(selected));

  return (
    <div class="town-station-stack">
      {kind === "smith" && (
        <section class="town-station-card">
          <h3 ref={fallback} tabIndex={-1}>
            {equipmentLabel(selected)}
            <span class="town-station-badge">
              {equippedNow(demo, selected) ? "穿戴中" : "背包"}
            </span>
          </h3>
          <EquipmentDetails item={selected} />
        </section>
      )}
      <dialog
        ref={dialog}
        class="town-station-card town-station-review"
        aria-labelledby={titleId}
        aria-describedby={detailId}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        {stage &&
          ("review" in stage ? (
            <>
              <h3 id={titleId} tabIndex={-1} ref={heading}>
                確認{stage.review.offer.action}
              </h3>
              <p id={detailId}>
                {stage.review.equipment && (
                  <>
                    <strong>{stage.review.equipment}</strong>
                    <br />
                  </>
                )}
                {stage.review.offer.detail}
              </p>
              <ResourceStrip demo={demo} />
              <div class="town-station-buttons">
                <button
                  type="button"
                  class="town-station-action town-station-primary"
                  onClick={() => confirm(stage.review)}
                >
                  確認交易
                </button>
                <button type="button" class="town-station-action" onClick={close}>
                  取消
                </button>
              </div>
            </>
          ) : (
            <>
              <h3 id={titleId} tabIndex={-1} ref={heading}>
                交易結果
              </h3>
              <p id={detailId} role="status">
                {stage.result}
              </p>
              <ResourceStrip demo={demo} />
              <button type="button" class="town-station-action" onClick={close}>
                完成
              </button>
            </>
          ))}
      </dialog>
      {kind === "shop" ? (
        <>
          <section class="town-station-card">
            <h3 ref={fallback} tabIndex={-1}>
              購買
            </h3>
            <div class="town-station-row">
              <span>
                <strong>紅藥</strong>
                <small>每瓶 5 金 · 已有 {state.potions} 瓶 · 回復 40 生命</small>
              </span>
              {offerButton(purchase)}
            </div>
            {purchase.unavailable && <p class="town-station-muted">{purchase.unavailable}</p>}
          </section>
          <section class="town-station-card">
            <h3>販賣</h3>
            <p class="town-station-muted">只收購素材，包含礦石。</p>
            {materialIds.map((id) => {
              const offer = sellOffer(state, id);
              return (
                <div class="town-station-row" key={id}>
                  <span>
                    <strong>{materials[id].name}</strong>
                    <small>
                      每個 {materials[id].price} 金 · 持有 {state.materials[id]} 個
                    </small>
                  </span>
                  {offerButton(offer)}
                </div>
              );
            })}
          </section>
        </>
      ) : (
        <>
          <section class="town-station-card">
            <h3>精煉</h3>
            {upgrade ? (
              <>
                <p>{upgrade.detail}</p>
                {upgrade.unavailable && <p class="town-station-muted">{upgrade.unavailable}</p>}
                {offerButton(upgrade)}
              </>
            ) : (
              <p class="town-station-muted">已達 +3。</p>
            )}
          </section>
          <section class="town-station-card">
            <h3>插卡與拔卡</h3>
            {selected.holes.length === 0 && <p class="town-station-muted">這件裝備沒有洞。</p>}
            {selected.holes.map((card, index) => {
              const usable = card ?? suitable;
              if (!usable) return null;
              const offer = cardOffer(state, selected, index, usable);
              return (
                <div class="town-station-row" key={index}>
                  <span>
                    <strong>{card ? cards[card].name : `空洞 · 可插${cards[usable].name}`}</strong>
                    <small>
                      {card ? "拔卡 10 金" : "插卡免費"} · 背包有 {state.cards[usable]} 張
                    </small>
                    {offer.unavailable && <small>{offer.unavailable}</small>}
                  </span>
                  {offerButton(offer)}
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}

export function StationPanel({
  section,
  demo,
  navigate,
  externalPicker = false,
}: Omit<PanelProps, "externalPicker"> & { section: TownSection; externalPicker?: boolean }) {
  const props = { demo, navigate, externalPicker };
  switch (section) {
    case "bag":
      return <BagPanel {...props} />;
    case "character":
      return <CharacterPanel key={demo.resetCount} {...props} />;
    case "shop":
      return <TradePanel key={`shop-${demo.resetCount}`} kind="shop" demo={demo} />;
    case "smith":
      return (
        <div class="town-station-stack">
          {!externalPicker && <EquipmentPicker demo={demo} />}
          <TradePanel
            key={`smith-${demo.resetCount}-${demo.selectedId}`}
            kind="smith"
            demo={demo}
          />
        </div>
      );
  }
}
