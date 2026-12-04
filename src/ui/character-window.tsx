import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { allocateStats, type Character, characterCombatStats } from "../domain/character";
import { remainingStatPoints, type Stats, statCap, statKeys, statPointCost } from "../domain/stats";

export const characterWindowId = "character-window";

function combatValues(character: Character) {
  const values = characterCombatStats(character);
  return {
    攻擊: String(values.attack),
    MATK: String(values.matk),
    HIT: String(values.hit),
    FLEE: `${values.flee}（完全迴避 ${values.perfectDodge.toFixed(1)}%）`,
    DEF: `${values.hardDef} + ${values.softDef}`,
    MDEF: `0 + ${values.softMdef}`,
    爆擊: `${values.critRate}%`,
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
  onClose,
  confirm,
}: {
  character: Character;
  onClose: () => void;
  confirm: (stats: Stats) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Stats>();
  const preview = draft ? allocateStats(character, draft) : character;
  const remaining = remainingStatPoints(character.baseLevel, character.stats);
  const previewRemaining = remainingStatPoints(character.baseLevel, preview.stats);
  const originalValues = combatValues(character);
  const previewValues = combatValues(preview);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.show();
    return () => element?.close();
  }, []);

  const adjust = (key: keyof Stats, delta: -1 | 1) => {
    setDraft({ ...preview.stats, [key]: preview.stats[key] + delta });
  };

  return (
    <dialog
      id={characterWindowId}
      ref={dialog}
      class="character-window"
      aria-labelledby="character-window-title"
    >
      <header>
        <h2 id="character-window-title">角色素質</h2>
        <button type="button" aria-label="關閉角色視窗" onClick={onClose}>
          ×
        </button>
      </header>
      <div class="character-window-columns">
        <div>
          <table class="stat-allocation" aria-label="六維素質">
            <thead>
              <tr>
                <th scope="col">素質</th>
                <th scope="col">基礎 + 加成</th>
                <th scope="col">成本</th>
                <th scope="col" aria-label="調整" />
              </tr>
            </thead>
            <tbody>
              {statKeys.map((key) => {
                const label = key.toUpperCase();
                const before = character.stats[key];
                const after = preview.stats[key];
                const cost = statPointCost(after);
                return (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>
                      <PreviewValue before={before} after={after} /> + 0
                    </td>
                    <td>{after === statCap ? "—" : cost}</td>
                    <td class="stat-stepper">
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
    </dialog>
  );
}
