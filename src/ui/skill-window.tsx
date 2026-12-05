import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { type FirstAidCastOutcome, firstAid } from "../domain/first-aid";
import type { SkillDetails } from "../session/skill-details";
import { ProgressWindow } from "./progress-window";

export const skillWindowId = "skill-window";

const firstAidRejection = {
  locked: "尚未習得急救",
  downed: "角色已倒下",
  "full-health": "生命已滿",
  "insufficient-sp": "SP 不足",
  "skill-delay": "技能後延中",
} satisfies Record<Exclude<FirstAidCastOutcome["type"], "healed">, string>;

export function SkillWindow({
  details,
  onClose,
  headerActions,
  learn,
  castFirstAid,
}: {
  details: SkillDetails;
  onClose: () => void;
  headerActions?: ComponentChildren;
  learn: (level: number) => void;
  castFirstAid?: () => FirstAidCastOutcome | undefined;
}) {
  const {
    level,
    maxLevel,
    sittingUnlocked,
    sittingLevel,
    maxed,
    remainingPoints,
    nextLevel,
    firstAidLearned,
  } = details;
  const [firstAidFeedback, setFirstAidFeedback] = useState("");
  return (
    <ProgressWindow id={skillWindowId} title="技能" onClose={onClose} headerActions={headerActions}>
      {firstAidLearned && (
        <div class="skill-summary">
          <span>
            急救　回復 {firstAid.healing} HP，消耗 {firstAid.spCost} SP，後延{" "}
            {firstAid.delayMs / 1000} 秒
          </span>
          {castFirstAid && (
            <div>
              <button
                type="button"
                onClick={() => {
                  const outcome = castFirstAid();
                  setFirstAidFeedback(
                    outcome?.type === "healed"
                      ? `急救回復 ${outcome.recovered} HP`
                      : outcome
                        ? firstAidRejection[outcome.type]
                        : "目前無法施放急救",
                  );
                }}
              >
                施放急救
              </button>{" "}
              <span role="status">{firstAidFeedback}</span>
            </div>
          )}
        </div>
      )}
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
