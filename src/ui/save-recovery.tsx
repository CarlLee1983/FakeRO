import type { GameSession, SessionSnapshot } from "../session/game-session";

export function SaveRecovery({
  problem,
  session,
}: {
  problem: NonNullable<SessionSnapshot["loadProblem"]>;
  session: GameSession;
}) {
  if (problem.status === "read-failed") {
    return (
      <section class="town save-recovery" aria-labelledby="recovery-title">
        <h1 id="recovery-title">無法讀取存檔</h1>
        <p>請確認瀏覽器允許儲存此網站的資料，再重新讀取。</p>
        <button type="button" onClick={() => session.dispatch({ type: "retry-load" })}>
          重試讀取
        </button>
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
