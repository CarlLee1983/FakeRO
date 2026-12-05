import { useId } from "preact/hooks";
import { codexItemKey } from "../session/codex";
import type { TownDetails } from "../session/town-details";
import { ItemSource, type ShowItemSource } from "./codex";

export type WorkbenchDetails = TownDetails["workbench"];
export type Equipment = WorkbenchDetails["equipment"][number];
export type EquipmentAction = Parameters<WorkbenchDetails["previewEquipment"]>[1];
export type EquipmentInstanceId = Equipment["id"];
export type EquipmentPosition = NonNullable<Parameters<WorkbenchDetails["previewEquipment"]>[2]>;

export function equipmentLabel({ name, id, refine }: Equipment) {
  return `+${refine} ${name} #${id}`;
}

export function EquipmentLabel({ item }: { item: Equipment }) {
  return (
    <>
      {equipmentLabel(item)}
      {item.worn && <span class="equipment-worn"> 穿戴中</span>}
    </>
  );
}

export function EquipmentSource({ item, onLookup }: { item: Equipment; onLookup: ShowItemSource }) {
  return (
    <ItemSource
      name={item.name}
      itemKey={codexItemKey("equipment", item.kindId)}
      onLookup={onLookup}
    />
  );
}

export function EquipmentRequirement({ item }: { item: Equipment }) {
  return (
    <p class="equipment-requirements">
      {item.weaponTypeName ?? item.slotName} · {item.requirements}
    </p>
  );
}

export function EquipmentChoices({
  item,
  onChange,
  compact = false,
}: {
  item: Equipment;
  compact?: boolean;
  onChange: (
    action: EquipmentAction,
    position: EquipmentPosition,
    trigger: HTMLButtonElement,
  ) => void;
}) {
  const reasonId = useId();
  return (
    <div class="equipment-choices">
      {item.equipOptions
        .filter(({ position }) => !item.worn || position === item.wornPosition)
        .map(({ name, position, reason }) => {
          const action = item.worn ? "unequip" : "equip";
          const verb = item.worn ? "卸下" : "穿戴";
          const restriction = item.worn ? undefined : reason;
          const descriptionId = `${reasonId}-${position}`;
          const suffix = item.slot === "accessory" ? `（${name}）` : "";
          const label = `${verb} ${equipmentLabel(item)}${suffix}`;
          return (
            <div key={position}>
              <button
                type="button"
                aria-label={compact ? label : undefined}
                aria-disabled={restriction ? true : undefined}
                aria-describedby={restriction ? descriptionId : undefined}
                onClick={({ currentTarget }) => {
                  if (!restriction) onChange(action, position, currentTarget);
                }}
              >
                {compact ? `${verb}${suffix}` : label}
              </button>
              {restriction && <p id={descriptionId}>{restriction}</p>}
            </div>
          );
        })}
    </div>
  );
}

export type EquipmentChange = (
  id: EquipmentInstanceId,
  action: EquipmentAction,
  position: EquipmentPosition,
) => boolean;
