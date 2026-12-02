import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { codexItemKey } from "../session/codex";
import type { GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { ItemSource, type ShowItemSource } from "./codex";
import { InsertCard } from "./insert-card";
import { RefineAction } from "./refine-action";
import { TransactionDialog } from "./transaction-dialog";
import { UnsocketCard } from "./unsocket-card";

type WorkbenchDetails = TownDetails["workbench"];
type Equipment = WorkbenchDetails["equipment"][number];
type Stack = {
  id: string;
  name: string;
  count: number;
  sourceKey?: ReturnType<typeof codexItemKey>;
};

type EquipmentAction = Parameters<WorkbenchDetails["previewEquipment"]>[1];
type EquipmentInstanceId = Equipment["id"];

function equipmentLabel({ name, id, refine }: Equipment) {
  return `+${refine} ${name} #${id}`;
}

function EquipmentLabel({ item }: { item: Equipment }) {
  return (
    <>
      {equipmentLabel(item)}
      {item.worn && <span class="equipment-worn"> 穿戴中</span>}
    </>
  );
}

function StackGroup({
  title,
  stacks,
  onLookup,
}: {
  title: string;
  stacks: readonly Stack[];
  onLookup?: ShowItemSource;
}) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {stacks.length > 0 ? (
        <dl class="stats">
          {stacks.map(({ id, name, count, sourceKey }) => (
            <div key={id}>
              <dt>
                <span>{name}</span>
                {onLookup && sourceKey && (
                  <ItemSource name={name} itemKey={sourceKey} onLookup={onLookup} />
                )}
              </dt>
              <dd>{count}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>無</p>
      )}
    </section>
  );
}

function EquipmentSource({ item, onLookup }: { item: Equipment; onLookup: ShowItemSource }) {
  return (
    <ItemSource
      name={item.name}
      itemKey={codexItemKey("equipment", item.kindId)}
      onLookup={onLookup}
    />
  );
}

function Inventory({ details, onLookup }: { details: WorkbenchDetails; onLookup: ShowItemSource }) {
  return (
    <section
      class="town-panel"
      id="workbench-inventory"
      aria-labelledby="workbench-inventory-title"
    >
      <h3 id="workbench-inventory-title">背包</h3>
      {details.equipment.length > 0 ? (
        <ul class="equipment-list" aria-label="裝備">
          {details.equipment.map((item) => (
            <li key={item.id} class="equipment-source-row">
              <span>
                <EquipmentLabel item={item} />
              </span>
              <EquipmentSource item={item} onLookup={onLookup} />
              {item.sockets.map(
                ({ card }, index) =>
                  card && (
                    <span class="socket-source-row" key={index}>
                      {card.name}
                      <ItemSource
                        name={card.name}
                        itemKey={codexItemKey("card", card.id)}
                        onLookup={onLookup}
                      />
                    </span>
                  ),
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>沒有裝備</p>
      )}
      <StackGroup title="素材" stacks={details.materials} />
      <StackGroup title="消耗品" stacks={details.consumables} />
      <StackGroup
        title="未插卡片"
        stacks={details.cards.map((card) => ({
          ...card,
          sourceKey: codexItemKey("card", card.id),
        }))}
        onLookup={onLookup}
      />
    </section>
  );
}

function EquipmentColumn({ title, item }: { title: string; item: Equipment | undefined }) {
  return (
    <section aria-label={title}>
      <h4>{title}</h4>
      {item ? (
        <>
          <strong>{equipmentLabel(item)}</strong>
          <dl class="equipment-details">
            <div>
              <dt>攻擊</dt>
              <dd>+{item.attack}</dd>
            </div>
            <div>
              <dt>防禦</dt>
              <dd>+{item.defense}</dd>
            </div>
            <div>
              <dt>精煉</dt>
              <dd>+{item.refine}</dd>
            </div>
            <div>
              <dt>洞數</dt>
              <dd>{item.sockets.length}</dd>
            </div>
            <div>
              <dt>洞內卡片</dt>
              <dd>{item.sockets.map(({ card }) => card?.name ?? "空洞").join("、") || "無洞"}</dd>
            </div>
            <div>
              <dt>效果</dt>
              <dd>
                {item.sockets
                  .flatMap(({ card }) => {
                    if (!card) return [];
                    const { effect } = card;
                    if (effect.type === "kill-energy") {
                      return `每次擊殺回復 ${effect.amount} 能量，上限 ${effect.maximum}`;
                    }
                    if (effect.type === "melee-damage") {
                      return `受到近戰傷害時，傷害乘 ${effect.multiplier}，向下取整，最低 ${effect.minimum}`;
                    }
                    return `迴旋半徑 +${effect.amount} px`;
                  })
                  .join("、") || "無"}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <p>未穿戴</p>
      )}
    </section>
  );
}

export type EquipmentChange = (id: EquipmentInstanceId, action: EquipmentAction) => boolean;

type EquipmentPreview = ReturnType<WorkbenchDetails["previewEquipment"]>;

function EquipmentTotals({ attack, defense }: EquipmentPreview) {
  return (
    <dl class="stats">
      <div>
        <dt>總攻擊</dt>
        <dd>
          {attack.before} → {attack.after}
        </dd>
      </div>
      <div>
        <dt>總防禦</dt>
        <dd>
          {defense.before} → {defense.after}
        </dd>
      </div>
    </dl>
  );
}

export function Workbench({
  details,
  onBack,
  onLookup,
  shop,
  onEquipmentChange,
  session,
  saveWarning,
}: {
  details: WorkbenchDetails;
  onBack: () => void;
  onLookup: ShowItemSource;
  shop: ComponentChildren;
  onEquipmentChange: EquipmentChange;
  session: GameSession;
  saveWarning: string | null;
}) {
  const { equipment, equipped } = details;
  const [selectedId, select] = useState(
    () => equipped.weapon ?? equipped.armor ?? equipment[0]?.id,
  );
  const [panel, setPanel] = useState<"equipment" | "inventory" | "shop">("equipment");
  const [confirmation, setConfirmation] = useState<{
    title: string;
    equipmentId: EquipmentInstanceId;
    action: EquipmentAction;
    values: EquipmentPreview;
    trigger: HTMLButtonElement;
  }>();
  const title = useRef<HTMLHeadingElement>(null);
  const selected = equipment.find(({ id }) => id === selectedId);
  const action = selected?.worn ? "unequip" : "equip";
  const verb = action === "equip" ? "穿戴" : "卸下";
  const values = selected && details.previewEquipment(selected.id, action);

  useLayoutEffect(() => title.current?.focus(), []);

  return (
    <section class="workbench" aria-labelledby="workbench-title">
      <h2 id="workbench-title" ref={title} tabIndex={-1}>
        裝備工作桌
      </h2>
      <div class="workbench-actions">
        <button
          type="button"
          aria-expanded={panel === "inventory"}
          aria-controls={panel === "inventory" ? "workbench-inventory" : undefined}
          onClick={() => setPanel(panel === "inventory" ? "equipment" : "inventory")}
        >
          背包
        </button>
        <button
          type="button"
          aria-expanded={panel === "shop"}
          aria-controls={panel === "shop" ? "workbench-shop" : undefined}
          onClick={() => setPanel(panel === "shop" ? "equipment" : "shop")}
        >
          商店
        </button>
        <button type="button" onClick={onBack}>
          返回風車鎮
        </button>
      </div>
      {panel === "shop" ? (
        shop
      ) : panel === "inventory" ? (
        <Inventory details={details} onLookup={onLookup} />
      ) : (
        <div class="workbench-grid">
          <section class="town-panel" aria-labelledby="workbench-equipment-title">
            <h3 id="workbench-equipment-title">裝備清單</h3>
            {equipment.length > 0 ? (
              <ul class="equipment-list">
                {equipment.map((item) => (
                  <li key={item.id} class="equipment-source-row">
                    <button
                      type="button"
                      aria-pressed={item.id === selectedId}
                      onClick={() => select(item.id)}
                    >
                      <EquipmentLabel item={item} />
                    </button>
                    <EquipmentSource item={item} onLookup={onLookup} />
                  </li>
                ))}
              </ul>
            ) : (
              <p>沒有裝備</p>
            )}
          </section>
          <section class="town-panel" aria-labelledby="workbench-selection-title">
            <h3 id="workbench-selection-title">
              {selected ? equipmentLabel(selected) : "目前穿戴"}
            </h3>
            <dl class="stats">
              <div>
                <dt>武器</dt>
                <dd>{equipment.find(({ id }) => id === equipped.weapon)?.name ?? "未穿戴"}</dd>
              </div>
              <div>
                <dt>防具</dt>
                <dd>{equipment.find(({ id }) => id === equipped.armor)?.name ?? "未穿戴"}</dd>
              </div>
            </dl>
            {selected && values && (
              <>
                <section class="equipment-comparison" aria-label={`${selected.slotName}比較`}>
                  <EquipmentColumn
                    title="目前穿戴"
                    item={equipment.find(({ id }) => id === equipped[selected.slot])}
                  />
                  <EquipmentColumn
                    title={selected.worn ? "卸下後" : "換穿後"}
                    item={selected.worn ? undefined : selected}
                  />
                </section>
                <EquipmentTotals {...values} />
                <div class="workbench-actions">
                  <button
                    type="button"
                    onClick={(event) =>
                      setConfirmation({
                        title: `${verb} ${equipmentLabel(selected)}`,
                        equipmentId: selected.id,
                        action,
                        values,
                        trigger: event.currentTarget,
                      })
                    }
                  >
                    {verb} {equipmentLabel(selected)}
                  </button>
                  <RefineAction item={selected} session={session} saveWarning={saveWarning} />
                </div>
                <InsertCard
                  key={selected.id}
                  onLookup={onLookup}
                  item={selected}
                  equipmentLabel={equipmentLabel(selected)}
                  session={session}
                  saveWarning={saveWarning}
                />
                <UnsocketCard
                  key={`unsocket-${selected.id}`}
                  item={selected}
                  fee={details.unsocketCardFee}
                  equipmentLabel={equipmentLabel(selected)}
                  session={session}
                  saveWarning={saveWarning}
                />
              </>
            )}
          </section>
        </div>
      )}
      {confirmation && (
        <TransactionDialog
          title={confirmation.title}
          onConfirm={() =>
            onEquipmentChange(confirmation.equipmentId, confirmation.action)
              ? `已${confirmation.title}`
              : `無法${confirmation.title}`
          }
          onClose={() => setConfirmation(undefined)}
          trigger={confirmation.trigger}
          saveWarning={saveWarning}
        >
          <EquipmentTotals {...confirmation.values} />
        </TransactionDialog>
      )}
    </section>
  );
}
