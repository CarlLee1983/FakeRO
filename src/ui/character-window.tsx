import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import {
  allocateStats,
  type Character,
  characterCombatStats,
  effectiveCharacterStats,
} from "../domain/character";
import { remainingStatPoints, type Stats, statCap, statKeys, statPointCost } from "../domain/stats";

import { jobNames } from "../session/town-details";
import { ProgressWindow } from "./progress-window";

export const characterWindowId = "character-window";

function combatValues(character: Character, touchMode: boolean, ironWallHardDef: number) {
  const values = characterCombatStats(character);
  const dodge = values.perfectDodge.toFixed(1);
  return {
    攻擊: String(values.attack),
    MATK: String(values.matk),
    HIT: String(values.hit),
    FLEE: touchMode ? `${values.flee} + ${dodge}%` : `${values.flee}（完全迴避 ${dodge}%）`,
    DEF: `${values.hardDef + ironWallHardDef} + ${values.softDef}`,
    MDEF: `0 + ${values.softMdef}`,
    爆擊: `${Number(values.critRate.toFixed(2))}%`,
    ASPD: String(values.aspd),
  };
}

const combatLabels = ["攻擊", "MATK", "HIT", "FLEE", "DEF", "MDEF", "爆擊", "ASPD"] as const;
function PreviewValue({ before, after }: { before: string | number; after: string | number }) {
  return before === after ? (
    before
  ) : (
    <span class="stat-changed">
      {before} → {after}
    </span>
  );
}

export function CharacterWindow({
  character,
  touchMode,
  ironWallHardDef = 0,
  onClose,
  headerActions,
  confirm,
}: {
  character: Character;
  touchMode: boolean;
  ironWallHardDef?: number;
  onClose: () => void;
  headerActions?: ComponentChildren;
  confirm: (stats: Stats) => void;
}) {
  const [draft, setDraft] = useState<Stats>();
  const preview = draft ? allocateStats(character, draft) : character;
  const remaining = remainingStatPoints(character.baseLevel, character.stats);
  const previewRemaining = remainingStatPoints(character.baseLevel, preview.stats);
  const effective = effectiveCharacterStats(character);
  const originalValues = combatValues(character, touchMode, ironWallHardDef);
  const previewValues = combatValues(preview, touchMode, ironWallHardDef);

  const adjust = (key: keyof Stats, delta: -1 | 1) => {
    setDraft({ ...preview.stats, [key]: preview.stats[key] + delta });
  };

  return (
    <ProgressWindow
      id={characterWindowId}
      title="角色素質"
      label="角色"
      onClose={onClose}
      headerActions={
        <>
          <span>
            {jobNames[character.job]} Job {character.jobLevel}
          </span>
          <span>
            HP 上限 <PreviewValue before={character.maxHealth} after={preview.maxHealth} />
          </span>
          <span>
            SP 上限 <PreviewValue before={character.maxSp} after={preview.maxSp} />
          </span>
          {headerActions}
        </>
      }
    >
      <div class="character-window-columns">
        <div>
          <table
            class="stat-allocation"
            role={touchMode ? "table" : undefined}
            aria-label="六維素質"
          >
            <thead>
              <tr>
                <th scope="col">素質</th>
                <th scope="col">基礎 + 加成</th>
                <th scope="col">成本</th>
                <th scope="col" aria-label="調整" />
              </tr>
            </thead>
            {/* Keep the table semantics when the touch layout uses grid. */}
            <tbody role={touchMode ? "rowgroup" : undefined}>
              {statKeys.map((key) => {
                const label = key.toUpperCase();
                const before = character.stats[key];
                const after = preview.stats[key];
                const cost = statPointCost(after);
                return (
                  <tr key={key} role={touchMode ? "row" : undefined}>
                    <th scope="row" role={touchMode ? "rowheader" : undefined}>
                      {label}
                    </th>
                    <td role={touchMode ? "cell" : undefined}>
                      <PreviewValue before={before} after={after} /> + {effective[key] - before}
                    </td>
                    <td class="stat-cost" role={touchMode ? "cell" : undefined}>
                      <span class="touch-stat-cost-label">需 </span>
                      {after === statCap ? "—" : cost}
                    </td>
                    <td class="stat-stepper" role={touchMode ? "cell" : undefined}>
                      <button
                        type="button"
                        aria-label={`減少預覽 ${label}`}
                        disabled={after <= before}
                        onClick={() => adjust(key, -1)}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        aria-label={`增加 ${label}`}
                        disabled={after === statCap || previewRemaining < cost}
                        onClick={() => adjust(key, 1)}
                      >
                        ＋
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <dl class="character-derived">
          {combatLabels.map((label) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <PreviewValue before={originalValues[label]} after={previewValues[label]} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <footer>
        <div aria-live="polite">
          <strong>剩餘素質點 {remaining}</strong>
          {preview !== character && <span>預覽花費 {remaining - previewRemaining} 點</span>}
        </div>
        <button type="button" disabled={preview === character} onClick={() => setDraft(undefined)}>
          取消預覽
        </button>
        <button
          type="button"
          disabled={preview === character}
          onClick={() => {
            confirm(preview.stats);
            setDraft(undefined);
          }}
        >
          確認加點
        </button>
      </footer>
    </ProgressWindow>
  );
}
