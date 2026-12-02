import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { meadowPreview, type TownDetails } from "../session/town-details";
import { Workbench } from "./workbench";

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

export function Town({ details, depart }: { details: TownDetails; depart: () => void }) {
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
          details={details.workbench}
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
          <section class="town-panel hunting-ground" aria-labelledby="meadow-title">
            <h2 id="meadow-title">{meadowPreview.name}</h2>
            <dl>
              <div>
                <dt>主要怪物</dt>
                <dd>{meadowPreview.monsters.join("、")}</dd>
              </div>
              <div>
                <dt>可得素材</dt>
                <dd>{meadowPreview.materials.join("、")}</dd>
              </div>
            </dl>
            <button type="button" onClick={depart}>
              出發前往風車草原
            </button>
          </section>
        </div>
      )}
    </section>
  );
}
