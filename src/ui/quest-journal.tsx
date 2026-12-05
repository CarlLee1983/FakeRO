import type { ComponentChildren } from "preact";
import type { Character } from "../domain/character";
import { questJournal } from "../domain/quests";
import { ProgressWindow } from "./progress-window";

export const questJournalId = "quest-journal";

export function QuestJournal({
  quests,
  onClose,
  headerActions,
  onAbandonTrial,
}: {
  quests: Character["quests"];
  onClose: () => void;
  headerActions?: ComponentChildren;
  onAbandonTrial?: () => void;
}) {
  const entries = questJournal(quests);
  return (
    <ProgressWindow
      id={questJournalId}
      title="任務日誌"
      onClose={onClose}
      headerActions={headerActions}
    >
      <div class="quest-journal-entries">
        {(
          [
            ["in-progress", "進行中"],
            ["completed", "已完成"],
          ] as const
        ).map(([status, label]) => {
          const questsByStatus = entries.filter((entry) => entry.status === status);
          return (
            <section key={status} aria-labelledby={`quests-${status}`}>
              <h3 id={`quests-${status}`}>{label}</h3>
              {questsByStatus.length > 0 ? (
                <ul>
                  {questsByStatus.map(({ id, name, objective, count }) => (
                    <li key={id}>
                      <strong>{name}</strong>
                      {objective && <span>{objective}</span>}
                      {count && (
                        <span>
                          {count.current} / {count.target}
                        </span>
                      )}
                      {id === "ironGuardTrial" && status === "in-progress" && onAbandonTrial && (
                        <button type="button" onClick={onAbandonTrial}>
                          放棄試煉
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>無</p>
              )}
            </section>
          );
        })}
      </div>
    </ProgressWindow>
  );
}
