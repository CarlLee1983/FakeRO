import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { HuntGroundPreview } from "../domain/hunting-ground";
import type { Id } from "../domain/meadow";
import type { GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { type EquipmentChange, Workbench } from "./workbench";

function Experience({
  name,
  progress: { level, amount, required },
}: {
  name: "Base" | "Job";
  progress: TownDetails["base"];
}) {
  return (
    <div class="experience">
      <div class="experience-label">
        <strong>
          {name} 等級 {level}
        </strong>
        <span>{required === 0 ? "MAX" : `${amount} / ${required}`}</span>
      </div>
      <progress
        aria-label={`${name} 經驗`}
        max={required || 1}
        value={required === 0 ? 1 : amount}
      />
    </div>
  );
}

export function Town({
  session,
  details,
  grounds,
  shop,
  depart,
  onEquipmentChange,
  saveWarning,
}: {
  session: GameSession;
  details: TownDetails;
  grounds: readonly HuntGroundPreview[];
  onEquipmentChange: EquipmentChange;
  saveWarning: string | null;
  shop: ComponentChildren;
  depart: (groundId: Id<"hunting-ground">) => void;
}) {
  const [showWorkbench, setShowWorkbench] = useState(false);
  const workbenchEntry = useRef<HTMLButtonElement>(null);
  const restoreEntryFocus = useRef(false);
  useLayoutEffect(() => {
    if (!showWorkbench && restoreEntryFocus.current) {
      restoreEntryFocus.current = false;
      workbenchEntry.current?.focus();
    }
  }, [showWorkbench]);

  return (
    <section class="town" aria-labelledby="town-title">
      <header class="town-header">
        <p>風車鎮獵記</p>
        <h1 id="town-title">風車鎮</h1>
      </header>
      {showWorkbench ? (
        <Workbench
          session={session}
          details={details.workbench}
          onEquipmentChange={onEquipmentChange}
          saveWarning={saveWarning}
          shop={shop}
          onBack={() => {
            restoreEntryFocus.current = true;
            setShowWorkbench(false);
          }}
        />
      ) : (
        <div class="town-grid">
          <section class="town-panel" aria-labelledby="character-title">
            <h2 id="character-title">角色狀態</h2>
            <Experience name="Base" progress={details.base} />
            <Experience name="Job" progress={details.job} />
            <dl class="stats">
              <div>
                <dt>生命上限</dt>
                <dd>{details.maxHealth}</dd>
              </div>
              <div>
                <dt>攻擊</dt>
                <dd>{details.attack}</dd>
              </div>
              <div>
                <dt>防禦</dt>
                <dd>{details.defense}</dd>
              </div>
              <div>
                <dt>錢</dt>
                <dd>{details.money}</dd>
              </div>
              <div>
                <dt>紅藥</dt>
                <dd>{details.potions}</dd>
              </div>
              {details.materials.map(({ id, name, count }) => (
                <div key={id}>
                  <dt>{name}</dt>
                  <dd>{count}</dd>
                </div>
              ))}
            </dl>
            <button ref={workbenchEntry} type="button" onClick={() => setShowWorkbench(true)}>
              裝備工作桌
            </button>
          </section>
          {grounds.map(({ id, name, monsters, drops, recommendedLevel }) => (
            <section key={id} class="town-panel hunting-ground" aria-labelledby={`${id}-title`}>
              <h2 id={`${id}-title`}>{name}</h2>
              {recommendedLevel !== undefined && <p>建議 Base Lv.{recommendedLevel}</p>}
              <dl>
                <div>
                  <dt>主要怪物</dt>
                  <dd>{monsters.join("、")}</dd>
                </div>
                <div>
                  <dt>可得物品</dt>
                  <dd>{drops.join("、")}</dd>
                </div>
              </dl>
              <button type="button" onClick={() => depart(id)}>
                出發前往{name}
              </button>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
