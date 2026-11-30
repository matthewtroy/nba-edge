import type { SlateGame } from "@lib/types";
import type { LiveGameBoard } from "@lib/live-source";
import type { LiveLegView } from "@lib/live-leg";
import { legLiveGameStatusLine } from "@lib/live-game-status";

export function LegLiveGameStatus({
  board,
  slateGame,
  liveView,
  className = "",
  reserveWhenLive = true,
}: {
  board?: LiveGameBoard;
  slateGame?: SlateGame;
  liveView?: LiveLegView;
  className?: string;
  /** When true, reserve line height during live to avoid layout shift. */
  reserveWhenLive?: boolean;
}) {
  const row = legLiveGameStatusLine(board, slateGame, liveView);
  if (!row && !(reserveWhenLive && board?.phase === "live")) return null;
  const text = row?.text;
  const reserve = row?.reserveSpace && reserveWhenLive;
  return (
    <p
      className={`text-[9px] leading-snug tabular-nums text-white/40 whitespace-normal break-words text-right ${
        reserve ? "min-h-[26px]" : ""
      } ${className}`}
      data-testid="leg-live-game-status"
    >
      {text ?? (reserve ? "\u00a0" : null)}
    </p>
  );
}