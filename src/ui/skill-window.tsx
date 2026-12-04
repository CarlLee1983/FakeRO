import type { ComponentChildren } from "preact";
import type { SkillDetails } from "../session/skill-details";
import { ProgressWindow } from "./progress-window";

export const skillWindowId = "skill-window";

export function SkillWindow({
  details,
  onClose,
  headerActions,
  learn,
}: {
  details: SkillDetails;
  onClose: () => void;
  headerActions?: ComponentChildren;
  learn: (level: number) => void;
}) {
  const { level, maxLevel, sittingUnlocked, sittingLevel, maxed, remainingPoints, nextLevel } =
    details;
  return (
    <ProgressWindow id={skillWindowId} title="技能" onClose={onClose} headerActions={headerActions}>
      <div class="skill-summary" aria-live="polite">
        <strong>
          基本技能 {level} / {maxLevel}
        </strong>
        <span>{sittingUnlocked ? "已解鎖坐下" : `${sittingLevel} 級解鎖坐下`}</span>
        {maxed && <span>基本技能已達轉職所需等級</span>}
      </div>
      <footer>
        <div aria-live="polite">
          <strong>剩餘技能點 {remainingPoints}</strong>
        </div>
        <button
          type="button"
          disabled={nextLevel === null}
          onClick={() => {
            if (nextLevel !== null) learn(nextLevel);
          }}
        >
          學習基本技能
        </button>
      </footer>
    </ProgressWindow>
  );
}
