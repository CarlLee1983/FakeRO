import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import type { GameSession } from "../session/game-session";
import type { ShowItemSource } from "./codex";
import {
  type Equipment,
  type EquipmentAction,
  type EquipmentChange,
  EquipmentChoices,
  type EquipmentInstanceId,
  EquipmentLabel,
  type EquipmentPosition,
  EquipmentRequirement,
  EquipmentSource,
  equipmentLabel,
  type WorkbenchDetails,
} from "./equipment-ui";
import { InsertCard } from "./insert-card";
import { Inventory } from "./inventory";
import { InventoryIcon } from "./inventory-icon";
import { RefineAction } from "./refine-action";
import { TransactionDialog } from "./transaction-dialog";
import { UnsocketCard } from "./unsocket-card";

function Loadout({ positions }: { positions: WorkbenchDetails["positions"] }) {
  return (
    <dl class="stats equipment-loadout" aria-label="目前穿戴">
      {positions.map(({ id, name, item }) => (
        <div key={id}>
          <dt>{name}</dt>
          <dd>{item ? equipmentLabel(item) : "未穿戴"}</dd>
        </div>
      ))}
    </dl>
  );
}

function EquipmentColumn({ title, item }: { title: string; item: Equipment | undefined }) {
  const cards = item?.sockets.flatMap(({ card }) => (card ? [card] : [])) ?? [];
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
                {cards.length === 0
                  ? "無"
                  : cards.map(({ id, effectLabel, scenario }, index) => (
                      <div key={`${id}-${index}`}>
                        <div>{effectLabel}</div>
                        <div>{scenario}</div>
                      </div>
                    ))}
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
  character,
  initialPanel = "equipment",
  details,
  onBack,
  onLookup,
  shop,
  onEquipmentChange,
  session,
  saveWarning,
}: {
  character: Character;
  initialPanel?: "equipment" | "shop";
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
  const [panel, setPanel] = useState<"equipment" | "inventory" | "shop">(initialPanel);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    equipmentId: EquipmentInstanceId;
    action: EquipmentAction;
    values: EquipmentPreview;
    position: EquipmentPosition;
    trigger: HTMLButtonElement;
  }>();
  const title = useRef<HTMLHeadingElement>(null);
  const selected = equipment.find(({ id }) => id === selectedId);
  const action = selected?.worn ? "unequip" : "equip";
  const position =
    selected?.wornPosition ?? selected?.equipOptions.find(({ reason }) => !reason)?.position;
  const values = selected && position && details.previewEquipment(selected.id, action, position);

  useLayoutEffect(() => {
    if (initialPanel === "equipment") title.current?.focus();
  }, [initialPanel]);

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
        <Inventory
          character={character}
          id="workbench-inventory"
          titleId="workbench-inventory-title"
          details={details}
          onLookup={onLookup}
          onEquipmentChange={onEquipmentChange}
        />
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
                      <InventoryIcon id={item.kindId} />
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
            <Loadout positions={details.positions} />
            {selected && (
              <>
                <EquipmentRequirement item={selected} />
                {values && position && (
                  <>
                    <section class="equipment-comparison" aria-label={`${selected.slotName}比較`}>
                      <EquipmentColumn
                        title="目前穿戴"
                        item={details.positions.find(({ id }) => id === position)?.item}
                      />
                      <EquipmentColumn
                        title={selected.worn ? "卸下後" : "換穿後"}
                        item={selected.worn ? undefined : selected}
                      />
                    </section>
                    <EquipmentTotals {...values} />
                  </>
                )}
                <div class="workbench-actions">
                  <EquipmentChoices
                    item={selected}
                    onChange={(action, position, trigger) => {
                      const verb = action === "equip" ? "穿戴" : "卸下";
                      const destination = details.positions.find(({ id }) => id === position);
                      const suffix =
                        selected.slot === "accessory" ? `（${destination?.name}）` : "";
                      setConfirmation({
                        title: `${verb} ${equipmentLabel(selected)}${suffix}`,
                        equipmentId: selected.id,
                        position,
                        action,
                        values: details.previewEquipment(selected.id, action, position),
                        trigger,
                      });
                    }}
                  />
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
            onEquipmentChange(confirmation.equipmentId, confirmation.action, confirmation.position)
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
