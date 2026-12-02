import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { TownDetails } from "../session/town-details";

type WorkbenchDetails = TownDetails["workbench"];
type Equipment = WorkbenchDetails["equipment"][number];
type Stack = { id: string; name: string; count: number };

const slotNames = { weapon: "武器", armor: "防具" } as const;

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

function StackGroup({ title, stacks }: { title: string; stacks: readonly Stack[] }) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {stacks.length > 0 ? (
        <dl class="stats">
          {stacks.map(({ id, name, count }) => (
            <div key={id}>
              <dt>{name}</dt>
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

function Inventory({ details }: { details: WorkbenchDetails }) {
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
            <li key={item.id}>
              <EquipmentLabel item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <p>沒有裝備</p>
      )}
      <StackGroup title="素材" stacks={details.materials} />
      <StackGroup title="消耗品" stacks={details.consumables} />
      <StackGroup title="未插卡片" stacks={details.cards} />
    </section>
  );
}

export function Workbench({
  details,
  onBack,
  shop,
}: {
  details: WorkbenchDetails;
  onBack: () => void;
  shop: ComponentChildren;
}) {
  const { equipment, equipped } = details;
  const [selectedId, select] = useState(
    () => equipped.weapon ?? equipped.armor ?? equipment[0]?.id,
  );
  const [panel, setPanel] = useState<"equipment" | "inventory" | "shop">("equipment");
  const title = useRef<HTMLHeadingElement>(null);
  const selected = equipment.find(({ id }) => id === selectedId);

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
        <Inventory details={details} />
      ) : (
        <div class="workbench-grid">
          <section class="town-panel" aria-labelledby="workbench-equipment-title">
            <h3 id="workbench-equipment-title">裝備清單</h3>
            {equipment.length > 0 ? (
              <ul class="equipment-list">
                {equipment.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={item.id === selectedId}
                      onClick={() => select(item.id)}
                    >
                      <EquipmentLabel item={item} />
                    </button>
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
            {selected && (
              <dl class="stats">
                <div>
                  <dt>部位</dt>
                  <dd>{slotNames[selected.slot]}</dd>
                </div>
                <div>
                  <dt>攻擊</dt>
                  <dd>+{selected.attack}</dd>
                </div>
                <div>
                  <dt>防禦</dt>
                  <dd>+{selected.defense}</dd>
                </div>
                <div>
                  <dt>洞</dt>
                  <dd>
                    {selected.sockets.map((card) => card?.name ?? "空洞").join("、") || "無洞"}
                  </dd>
                </div>
              </dl>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
