import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import type { ReviveVitals } from "../domain/death";
import type { CodexItemKey } from "../session/codex";
import type { GameSession } from "../session/game-session";
import type { TownDetails } from "../session/town-details";
import { Codex } from "./codex";
import type { EquipmentChange } from "./equipment-ui";
import { TownDialogue, type TownNpc, townNpcs } from "./town-dialogue";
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

function downloadPlaytest(session: GameSession) {
  const record = session.getPlaytestExport();
  if (!record) return;
  const link = document.createElement("a");
  link.href = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(record, null, 2))}`;
  link.download = "fakero-playtest.json";
  link.click();
}

export function Town({
  character,
  details,
  reviveVitals,
  grounds,
  shop,
  depart,
  onEquipmentChange,
  session,
  saveWarning,
  playtest,
  progressButtons,
  workbenchProgressButtons,
  trialNotice,
  onCharacterSelection,
}: {
  character: Character;
  details: TownDetails;
  reviveVitals: ReviveVitals | null;
  grounds: GameSession["huntingGroundPreviews"];
  onEquipmentChange: EquipmentChange;
  session: GameSession;
  saveWarning: string | null;
  playtest: boolean;
  progressButtons: ComponentChildren;
  workbenchProgressButtons: ComponentChildren;
  trialNotice: string | undefined;
  onCharacterSelection?: () => void;
  shop: ComponentChildren;
  depart: (groundId: GameSession["huntingGroundPreviews"][number]["id"]) => void;
}) {
  const [workbenchPanel, setWorkbenchPanel] = useState<"equipment" | "shop" | null>(null);
  const [dialogue, setDialogue] = useState<{ npc: TownNpc; trigger: HTMLButtonElement }>();
  const [codex, setCodex] = useState<{ itemKey?: CodexItemKey; trigger: HTMLButtonElement }>();
  const workbenchInvoker = useRef<string | null>(null);
  const restoreEntryFocus = useRef(false);
  const saveFailure = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!workbenchPanel && restoreEntryFocus.current) {
      restoreEntryFocus.current = false;
      const id = workbenchInvoker.current;
      if (id) document.getElementById(id)?.focus();
    }
  }, [workbenchPanel]);

  function openWorkbench(panel: "equipment" | "shop", trigger: HTMLButtonElement) {
    workbenchInvoker.current = trigger.id;
    setWorkbenchPanel(panel);
  }

  function returnToCharacterSelection(trigger?: HTMLButtonElement) {
    if (session.saveForCharacterSelection() === "saved") {
      onCharacterSelection?.();
    } else if (saveFailure.current && !saveFailure.current.open) {
      trigger?.focus();
      saveFailure.current.showModal();
    }
  }

  return (
    <section class="town" aria-labelledby="town-title">
      <header class="town-header">
        <div>
          <p>風車鎮獵記</p>
          <h1 id="town-title">風車鎮</h1>
        </div>
        <div class="town-header-actions">
          {workbenchPanel && workbenchProgressButtons}
          {onCharacterSelection && (
            <button
              type="button"
              class="town-return-to-selection"
              onClick={(event) => returnToCharacterSelection(event.currentTarget)}
            >
              返回選角
            </button>
          )}
          {playtest && (
            <button type="button" onClick={() => downloadPlaytest(session)}>
              匯出試玩紀錄
            </button>
          )}
        </div>
      </header>
      {onCharacterSelection && (
        <dialog
          ref={saveFailure}
          class="transaction-dialog town-save-failure"
          aria-labelledby="town-logout-title"
        >
          <h1 id="town-logout-title">無法儲存進度</h1>
          <p>你目前的進度仍保留在遊戲中。請重試儲存後返回選角，或留在城鎮繼續遊玩。</p>
          <form class="transaction-actions" method="dialog">
            <button type="submit" autofocus>
              繼續遊玩
            </button>
            <button type="button" onClick={() => returnToCharacterSelection()}>
              重試儲存
            </button>
          </form>
        </dialog>
      )}
      {trialNotice && (
        <p role="status" class="town-trial-notice">
          {trialNotice}
        </p>
      )}
      {workbenchPanel ? (
        <Workbench
          character={character}
          initialPanel={workbenchPanel}
          details={details.workbench}
          onLookup={(itemKey, trigger) => setCodex({ itemKey, trigger })}
          onEquipmentChange={onEquipmentChange}
          session={session}
          saveWarning={saveWarning}
          shop={shop}
          onBack={() => {
            restoreEntryFocus.current = true;
            setWorkbenchPanel(null);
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
                <dt>STR</dt>
                <dd>{details.statPanel.stats.str}</dd>
              </div>
              <div>
                <dt>AGI</dt>
                <dd>{details.statPanel.stats.agi}</dd>
              </div>
              <div>
                <dt>VIT</dt>
                <dd>{details.statPanel.stats.vit}</dd>
              </div>
              <div>
                <dt>INT</dt>
                <dd>{details.statPanel.stats.int}</dd>
              </div>
              <div>
                <dt>DEX</dt>
                <dd>{details.statPanel.stats.dex}</dd>
              </div>
              <div>
                <dt>LUK</dt>
                <dd>{details.statPanel.stats.luk}</dd>
              </div>
              <div>
                <dt>剩餘素質點</dt>
                <dd>{details.statPanel.remainingPoints}</dd>
              </div>
            </dl>
            <dl class="stats derived-stats">
              <div>
                <dt>HIT</dt>
                <dd>{details.statPanel.derived.hit}</dd>
              </div>
              <div>
                <dt>FLEE</dt>
                <dd>{details.statPanel.derived.flee}</dd>
              </div>
              <div>
                <dt>素質攻擊</dt>
                <dd>{details.statPanel.derived.statusAtk}</dd>
              </div>
              <div>
                <dt>MATK</dt>
                <dd>{details.statPanel.derived.matk}</dd>
              </div>
              <div>
                <dt>軟 DEF</dt>
                <dd>{details.statPanel.derived.softDef}</dd>
              </div>
              <div>
                <dt>爆擊率</dt>
                <dd>{Number(details.statPanel.derived.critRate.toFixed(2))}%</dd>
              </div>
              <div>
                <dt>完全迴避</dt>
                <dd>{details.statPanel.derived.perfectDodge.toFixed(1)}%</dd>
              </div>
              <div>
                <dt>{reviveVitals ? "HP" : "HP 上限"}</dt>
                <dd>
                  {reviveVitals && `${reviveVitals.health} / `}
                  {details.statPanel.derived.maxHp}
                </dd>
              </div>
              <div>
                <dt>{reviveVitals ? "SP" : "SP 上限"}</dt>
                <dd>
                  {reviveVitals && `${reviveVitals.sp} / `}
                  {details.statPanel.derived.maxSp}
                </dd>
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
            <div class="workbench-actions">
              <button
                id="town-workbench-entry"
                type="button"
                onClick={({ currentTarget }) => openWorkbench("equipment", currentTarget)}
              >
                裝備工作桌
              </button>
              <button
                type="button"
                onClick={({ currentTarget }) => setCodex({ trigger: currentTarget })}
              >
                圖鑑
              </button>
              {progressButtons}
            </div>
          </section>
          <section class="town-panel" aria-labelledby="town-npcs-title">
            <h2 id="town-npcs-title">城鎮 NPC</h2>
            <div class="workbench-actions">
              {(Object.keys(townNpcs) as TownNpc[]).map((npc) => (
                <button
                  id={`town-npc-${npc}`}
                  key={npc}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={({ currentTarget }) => setDialogue({ npc, trigger: currentTarget })}
                >
                  {townNpcs[npc]}
                </button>
              ))}
            </div>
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
      {dialogue && (
        <TownDialogue
          {...dialogue}
          character={character}
          session={session}
          onClose={() => setDialogue(undefined)}
          onService={(service) => {
            openWorkbench(service === "shop" ? "shop" : "equipment", dialogue.trigger);
            setDialogue(undefined);
          }}
          saveWarning={saveWarning}
        />
      )}
      {codex && <Codex details={details.codex} {...codex} onClose={() => setCodex(undefined)} />}
    </section>
  );
}
