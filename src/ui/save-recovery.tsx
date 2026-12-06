import type { GameSession, SessionSnapshot } from "../session/game-session";

export function SaveRecovery({
  problem,
  session,
  onCharacterSelection,
}: {
  problem: NonNullable<SessionSnapshot["loadProblem"]>;
  session: GameSession;
  onCharacterSelection?: () => void;
}) {
  if (onCharacterSelection) {
    const canRestore = problem.status === "recovery" && problem.backup;
    const canRetry = problem.status === "read-failed";
    return (
      <section class="town save-recovery" aria-labelledby="recovery-title">
        <h1 id="recovery-title">{canRetry ? "無法讀取存檔" : "存檔需要復原"}</h1>
        <p>
          {canRestore
            ? "無法使用主存檔。你可以從最近的備份繼續。"
            : "目前無法載入此角色。你可以返回選角選擇其他角色。"}
        </p>
        <div class="save-actions">
          {canRestore && (
            <button type="button" onClick={() => session.dispatch({ type: "restore-backup" })}>
              從備份還原
            </button>
          )}
          {canRetry && (
            <button type="button" onClick={() => session.dispatch({ type: "retry-load" })}>
              重試讀取
            </button>
          )}
          <button type="button" onClick={onCharacterSelection}>
            返回選角
          </button>
        </div>
      </section>
    );
  }

  if (problem.status === "legacy-save") {
    return (
      <section class="town save-recovery" aria-labelledby="recovery-title">
        <h1 id="recovery-title">舊版存檔，請開新角色</h1>
        <p>這份存檔是舊版格式，無法繼續使用。請開新角色重新開始。</p>
        <div class="save-actions">
          <button type="button" onClick={() => session.dispatch({ type: "start-new-character" })}>
            開新角色
          </button>
        </div>
      </section>
    );
  }

  if (problem.status === "read-failed") {
    return (
      <section class="town save-recovery" aria-labelledby="recovery-title">
        <h1 id="recovery-title">無法讀取存檔</h1>
        <p>你可以重試讀取，或使用新角色遊玩。選擇不存檔時，此次進度會在離開網頁後消失。</p>
        <div class="save-actions">
          <button type="button" onClick={() => session.dispatch({ type: "retry-load" })}>
            重試讀取
          </button>
          <button type="button" onClick={() => session.dispatch({ type: "play-without-saving" })}>
            不存檔遊玩
          </button>
        </div>
      </section>
    );
  }

  return (
    <section class="town save-recovery" aria-labelledby="recovery-title">
      <h1 id="recovery-title">存檔需要復原</h1>
      <p>
        {problem.backup
          ? "無法使用主存檔。你可以從最近的備份繼續，或開新角色。"
          : "主存檔及備份皆無法使用。你可以開新角色繼續遊玩。"}
      </p>
      <div class="save-actions">
        {problem.backup && (
          <button type="button" onClick={() => session.dispatch({ type: "restore-backup" })}>
            從備份還原
          </button>
        )}
        <button type="button" onClick={() => session.dispatch({ type: "start-new-character" })}>
          開新角色
        </button>
      </div>
    </section>
  );
}
