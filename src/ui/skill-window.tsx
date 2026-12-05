import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import {
  type IronGuardSkillId,
  ironGuardPrerequisiteLevel,
  ironGuardSkillMax,
} from "../domain/character-progression";
import { type FirstAidCastOutcome, firstAid } from "../domain/first-aid";
import type { SkillDetails } from "../session/skill-details";
import type { HotbarSources } from "./hunt-hotbar";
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
  learnIronGuard,
  hotbarSources,
  castFirstAid,
}: {
  details: SkillDetails;
  onClose: () => void;
  headerActions?: ComponentChildren;
  learn: (level: number) => void;
  learnIronGuard: (skill: IronGuardSkillId) => void;
  hotbarSources?: HotbarSources;
  castFirstAid?: () => FirstAidCastOutcome | undefined;
}) {
  const {
    level,
    job,
    ironGuard,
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
          {hotbarSources && (
            <button type="button" {...hotbarSources({ type: "skill", id: firstAid.id })}>
              配置急救
            </button>
          )}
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
        {maxed && job === "novice" && <span>基本技能已達轉職所需等級</span>}
      </div>
      {ironGuard.length > 0 && (
        <ul class="skill-tree" aria-label="鐵衛技能樹">
          {ironGuard.map((skill) => (
            <li class="skill-summary" key={skill.id}>
              <strong>
                {skill.name} {skill.level} / {ironGuardSkillMax}
              </strong>
              {skill.prerequisite && (
                <span>
                  前置 {skill.prerequisite} {ironGuardPrerequisiteLevel} 級
                </span>
              )}
              <span>{skill.description}</span>
              {skill.spCost !== null && skill.delayMs !== null && (
                <span>
                  消耗 {skill.spCost} SP，後延 {skill.delayMs / 1000} 秒
                </span>
              )}
              <div>
                <button
                  type="button"
                  disabled={!skill.canLearn}
                  onClick={() => learnIronGuard(skill.id)}
                >
                  學習{skill.name}
                </button>
                {skill.active && skill.level > 0 && hotbarSources && (
                  <button type="button" {...hotbarSources({ type: "skill", id: skill.active })}>
                    配置{skill.name}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <footer>
        <div aria-live="polite">
          <strong>剩餘技能點 {remainingPoints}</strong>
        </div>
        {job === "novice" && (
          <button
            type="button"
            disabled={nextLevel === null}
            onClick={() => {
              if (nextLevel !== null) learn(nextLevel);
            }}
          >
            學習基本技能
          </button>
        )}
      </footer>
    </ProgressWindow>
  );
}
