import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import { equipmentSlotKind } from "../domain/inventory";
import { redPotion } from "../domain/items";
import { codexItemKey } from "../session/codex";
import { ItemSource, type ShowItemSource } from "./codex";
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
import type { HotbarSources } from "./hunt-hotbar";
import { InventoryIcon } from "./inventory-icon";
import { PaperDollPreview } from "./paper-doll-preview";
import { ProgressWindow } from "./progress-window";

export const inventoryWindowId = "inventory-window";

type Stack = {
  id: string;
  name: string;
  count: number;
  sourceKey?: ReturnType<typeof codexItemKey>;
};

function StackGroup({
  title,
  stacks,
  onLookup,
  hotbarSources,
}: {
  title: string;
  stacks: readonly Stack[];
  onLookup?: ShowItemSource;
  hotbarSources?: HotbarSources;
}) {
  return (
    <section class="inventory-stack-group" aria-label={title}>
      <h3>{title}</h3>
      {stacks.length ? (
        <dl class="inventory-grid">
          {stacks.map(({ id, name, count, sourceKey }) => (
            <div class="inventory-stack" key={id}>
              <dt>
                <InventoryIcon id={id} />
                <span>{name}</span>
              </dt>
              <dd>
                {count}
                {hotbarSources && id === redPotion.id && (
                  <button
                    type="button"
                    {...hotbarSources({ type: "consumable", id: redPotion.id })}
                  >
                    配置紅藥
                  </button>
                )}
              </dd>
              {onLookup && sourceKey && (
                <div class="inventory-source">
                  <ItemSource name={name} itemKey={sourceKey} onLookup={onLookup} />
                </div>
              )}
            </div>
          ))}
        </dl>
      ) : (
        <p>無</p>
      )}
    </section>
  );
}

export function Inventory({
  character,
  details,
  onLookup,
  onEquipmentChange,
  id,
  titleId,
  hotbarSources,
}: {
  character: Character;
  details: WorkbenchDetails;
  onLookup?: ShowItemSource;
  onEquipmentChange: EquipmentChange;
  id?: string;
  titleId?: string;
  hotbarSources?: HotbarSources;
}) {
  const [selectedId, setSelectedId] = useState<EquipmentInstanceId>();
  const [selectedPosition, setSelectedPosition] = useState<EquipmentPosition>();
  const [result, setResult] = useState("");
  const keyboardInspection = useRef(false);
  const selectionPanel = useRef<HTMLDivElement>(null);
  const focusEquipmentAction = () => selectionPanel.current?.querySelector("button")?.focus();
  useLayoutEffect(() => {
    if (keyboardInspection.current) {
      keyboardInspection.current = false;
      focusEquipmentAction();
    }
  }, [selectedId]);
  const selected = details.equipment.find(({ id }) => id === selectedId);
  const activePosition = details.positions.find(({ id }) => id === selectedPosition);
  const select = (
    item: Equipment | undefined,
    position: EquipmentPosition | undefined,
    keyboard: boolean,
  ) => {
    if (keyboard && item) {
      if (item.id === selectedId) focusEquipmentAction();
      else keyboardInspection.current = true;
    }
    setSelectedId(item?.id);
    setSelectedPosition(position);
    setResult("");
  };

  const change = (item: Equipment, action: EquipmentAction, position: EquipmentPosition) => {
    const verb = action === "equip" ? "穿戴" : "卸下";
    const changed = onEquipmentChange(item.id, action, position);
    setSelectedPosition(position);
    setResult(`${changed ? "已" : "無法"}${verb} ${equipmentLabel(item)}`);
  };

  return (
    <section class="inventory" id={id} aria-labelledby={titleId}>
      {titleId && <h3 id={titleId}>背包</h3>}
      <div class="inventory-layout">
        <fieldset class="inventory-loadout" aria-label="目前穿戴">
          <div class="inventory-portrait">
            <PaperDollPreview character={character} />
          </div>
          {details.positions.map(({ id, name, item }) => {
            const label = `${name} · ${item ? equipmentLabel(item) : "未穿戴"}`;
            const assignment =
              selected &&
              !selected.worn &&
              selected.equipOptions.some(({ position, reason }) => position === id && !reason)
                ? selected
                : undefined;
            return (
              <button
                key={id}
                type="button"
                class="inventory-slot"
                data-position={id}
                data-empty={item ? undefined : ""}
                data-destination={assignment ? "" : undefined}
                aria-label={label}
                aria-pressed={id === selectedPosition}
                title={assignment ? `穿戴 ${equipmentLabel(assignment)} 到${name}` : label}
                onClick={(event) => {
                  if (assignment) change(assignment, "equip", id);
                  else select(item, id, event.detail === 0);
                }}
              >
                <InventoryIcon id={item?.kindId ?? `slot-${equipmentSlotKind(id)}`} />
                <span>{name}</span>
              </button>
            );
          })}
        </fieldset>
        <div class="inventory-items">
          {details.equipment.length ? (
            <ul class="inventory-grid" aria-label="裝備">
              {details.equipment.map((item) => {
                const suitable =
                  activePosition &&
                  item.equipOptions.some(
                    ({ position, reason }) => position === activePosition.id && !reason,
                  );
                return (
                  <li key={item.id} class="inventory-tile">
                    <button
                      type="button"
                      class="inventory-item"
                      data-suitable={suitable ? "" : undefined}
                      aria-pressed={item.id === selectedId}
                      title={equipmentLabel(item)}
                      onClick={(event) =>
                        select(
                          item,
                          suitable ? activePosition.id : item.wornPosition,
                          event.detail === 0,
                        )
                      }
                    >
                      <InventoryIcon id={item.kindId} />
                      {item.worn && (
                        <span class="inventory-worn-mark" aria-hidden="true">
                          ✓
                        </span>
                      )}
                      <span class="inventory-item-name" aria-hidden="true">
                        {item.name}
                      </span>
                      <span class="inventory-item-description">
                        <EquipmentLabel item={item} />
                      </span>
                    </button>
                    {onLookup && (
                      <div class="inventory-source">
                        <EquipmentSource item={item} onLookup={onLookup} />
                      </div>
                    )}
                    {item.sockets.map(
                      ({ card }, index) =>
                        card && (
                          <span class="inventory-card" key={index}>
                            <InventoryIcon id={card.id} />
                            {onLookup ? (
                              <ItemSource
                                name={card.name}
                                itemKey={codexItemKey("card", card.id)}
                                onLookup={onLookup}
                              />
                            ) : (
                              card.name
                            )}
                          </span>
                        ),
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>沒有裝備</p>
          )}
          {selected && (
            <div class="inventory-selection" ref={selectionPanel}>
              <p class="inventory-selection-summary">
                <strong>{equipmentLabel(selected)}</strong>
                {selected.attack > 0 && ` · 攻擊 +${selected.attack}`}
                {selected.defense > 0 && ` · 防禦 +${selected.defense}`}
              </p>
              <EquipmentRequirement item={selected} />
              <EquipmentChoices
                compact
                item={selected}
                onChange={(action, position) => change(selected, action, position)}
              />
            </div>
          )}
          {activePosition && !selected && (
            <p class="inventory-selection">{activePosition.name} · 未穿戴</p>
          )}
          <div role="status" class="inventory-status">
            {result}
          </div>
          <StackGroup title="消耗品" stacks={details.consumables} hotbarSources={hotbarSources} />
          <StackGroup title="素材" stacks={details.materials} />
          <StackGroup
            title="未插卡片"
            stacks={details.cards.map((card) => ({
              ...card,
              sourceKey: codexItemKey("card", card.id),
            }))}
            onLookup={onLookup}
          />
        </div>
      </div>
    </section>
  );
}

export function InventoryWindow({
  onClose,
  headerActions,
  ...inventory
}: {
  character: Character;
  details: WorkbenchDetails;
  onEquipmentChange: EquipmentChange;
  onClose: () => void;
  headerActions?: ComponentChildren;
  hotbarSources?: HotbarSources;
}) {
  return (
    <ProgressWindow
      id={inventoryWindowId}
      title="背包"
      onClose={onClose}
      headerActions={headerActions}
    >
      <Inventory {...inventory} />
    </ProgressWindow>
  );
}
