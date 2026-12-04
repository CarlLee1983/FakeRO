import type { ComponentChildren } from "preact";
import { basicSkill, type Character, canSit, remainingSkillPoints } from "../domain/character";
import { ProgressWindow } from "./progress-window";

export const skillWindowId = "skill-window";

export function SkillWindow({
  character,
  onClose,
  headerActions,
  learn,
}: {
  character: Character;
  onClose: () => void;
  headerActions?: ComponentChildren;
  learn: (level: number) => void;
}) {
  const level = character.skills.basic;
  const remaining = remainingSkillPoints(character.jobLevel, character.skills);
  return (
    <ProgressWindow id={skillWindowId} title="技能" onClose={onClose} headerActions={headerActions}>
      <div class="skill-summary" aria-live="polite">
        <strong>
          基本技能 {level} / {basicSkill.maxLevel}
        </strong>
        <span>{canSit(character) ? "已解鎖坐下" : `${basicSkill.sittingLevel} 級解鎖坐下`}</span>
        {level === basicSkill.maxLevel && <span>已達轉職條件</span>}
      </div>
      <footer>
        <div aria-live="polite">
          <strong>剩餘技能點 {remaining}</strong>
        </div>
        <button
          type="button"
          disabled={remaining === 0 || level === basicSkill.maxLevel}
          onClick={() => learn(level + 1)}
        >
          學習基本技能
        </button>
      </footer>
    </ProgressWindow>
  );
}
