import type { SlateGame } from "./types.js";
import type { LiveGameBoard } from "./live-source.js";
import { teamTricode } from "./team-abbrev.js";
import type { LiveLegView } from "./live-leg.js";

/** Normalise ESPN clock labels (Halftime → Half, etc.). */
export function formatLiveGameClockLabel(
  statusDetail: string,
  period: number | null
): string {
  const d = statusDetail.trim();
  if (!d) return period === 2 ? "Half" : "";
  const lower = d.toLowerCase();
  if (lower === "halftime" || lower === "half") return "Half";
  if (lower.startsWith("end of ") || lower.startsWith("end ")) {
    const m = d.match(/(\d)(?:st|nd|rd|th)/i);
    if (m) return `End Q${m[1]}`;
    if (period != null && period >= 1 && period <= 4) return `End Q${period}`;
  }
  if (/^ot\s*[-–]?\s*/i.test(d)) {
    return d.replace(/^ot\s*[-–]?\s*/i, (prefix) => {
      const otNum = period != null && period > 4 ? period - 4 : 1;
      return `OT${otNum} `;
    });
  }
  if (/^q\d/i.test(d)) return d;
  if (period != null && period > 4 && /^\d+:\d+/.test(d)) {
    const otNum = period - 4;
    return `OT${otNum} ${d}`;
  }
  return d;
}

export function formatLiveGameScoreboardLine(
  board: Pick<
    LiveGameBoard,
    "phase" | "awayAbbrev" | "homeAbbrev" | "awayScore" | "homeScore" | "statusDetail" | "period"
  >,
  slateGame?: Pick<SlateGame, "awayTeam" | "homeTeam">
): string | null {
  if (board.phase === "scheduled") return null;
  const away =
    board.awayAbbrev ??
    (slateGame ? teamTricode(slateGame.awayTeam) : "AWY");
  const home =
    board.homeAbbrev ??
    (slateGame ? teamTricode(slateGame.homeTeam) : "HME");
  const aScore = board.awayScore;
  const hScore = board.homeScore;
  if (board.phase === "final") return "Final";
  const clock = formatLiveGameClockLabel(board.statusDetail, board.period);
  if (aScore != null && hScore != null && clock) {
    return `${away} ${aScore}–${hScore} ${home} · ${clock}`;
  }
  if (clock && (aScore == null || hScore == null)) {
    return `${away} – ${home} · ${clock}`;
  }
  return clock || null;
}

/** Muted leg-row / sheet status: hidden pre-tip; Final until leg settled; full score while live. */
export function legLiveGameStatusLine(
  board: LiveGameBoard | undefined,
  slateGame: SlateGame | undefined,
  liveView: LiveLegView | undefined
): { text: string; reserveSpace: boolean } | null {
  if (!board || board.phase === "scheduled") return null;
  const settled =
    liveView != null &&
    (liveView.state === "won" ||
      liveView.state === "lost" ||
      liveView.state === "void");
  if (board.phase === "final") {
    if (settled) return null;
    return { text: "Final", reserveSpace: false };
  }
  const text = formatLiveGameScoreboardLine(board, slateGame);
  if (!text) return null;
  return { text, reserveSpace: true };
}