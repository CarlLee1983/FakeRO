import { useLayoutEffect, useState } from "preact/hooks";
import type { GameSession } from "../session/game-session";

export function PlaytestClock({
  session,
  paused,
  town,
}: {
  session: GameSession;
  paused: boolean;
  town?: boolean;
}) {
  const [seconds, setSeconds] = useState(0);
  useLayoutEffect(() => {
    const update = () => {
      const record = session.getPlaytestExport();
      if (record) setSeconds(Math.floor(record.playTimeMs / 1000));
    };
    update();
    if (paused) return;
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [session, paused]);

  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return (
    <span class="playtest-clock" data-town={town ? "" : undefined}>
      遊玩時間 {minutes}:{remainingSeconds}
    </span>
  );
}
