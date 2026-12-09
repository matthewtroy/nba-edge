import type { H2hLineupContext } from "./h2h-leg.js";
import type { Market, PlayerGameLog } from "./types.js";
import type { H2hMeetingSummary } from "./h2h-cache-types.js";
import {
  computeH2hVsOpponent,
  filterH2hLogs,
  filterH2hLogsTwoSeasons,
  h2hAsOfFromSlateDate,
  h2hReasonLine,
  H2H_MIN_MEETINGS_REASON,
  H2H_SEASON_FLOOR,
  espnSeasonYearsForH2h,
  summarizeH2hMeetings,
} from "./h2h-leg.js";

export {
  H2H_SEASON_FLOOR,
  espnSeasonYearsForH2h,
  filterH2hLogs,
  filterH2hLogsTwoSeasons,
  summarizeH2hMeetings,
} from "./h2h-leg.js";

function h2hStatAvg(summary: H2hMeetingSummary, market: Market): number {
  const stat = market.replace(/^q1/, "");
  if (stat === "reb") return summary.rebAvg;
  if (stat === "ast") return summary.astAvg;
  if (stat === "3pm" || stat === "threes") return summary.threesAvg;
  return summary.ptsAvg;
}

/** Always show when n ≥ 2 (current + prior season window). */
export function h2hReasonPhrase(input: {
  logs: PlayerGameLog[];
  playerId: string;
  defendingTeamId?: string;
  market: Market;
  line: number;
  opponentName?: string;
  seasonAvg?: { pts: number; reb: number; ast: number; threes: number };
  slateDate?: string;
  lineup?: H2hLineupContext;
}): string | undefined {
  const { defendingTeamId } = input;
  if (!defendingTeamId) return undefined;
  const asOf = h2hAsOfFromSlateDate(input.slateDate);
  const summary = computeH2hVsOpponent({
    logs: input.logs,
    defendingTeamId,
    opponentName: input.opponentName,
    market: input.market,
    line: input.line,
    asOf,
    lineup: input.lineup,
  });
  if (!summary || summary.meetings < H2H_MIN_MEETINGS_REASON) return undefined;
  return h2hReasonLine({
    summary,
    market: input.market,
    line: input.line,
    opponentName: input.opponentName,
    defendingTeamId,
    asOf,
  });
}

export { h2hStatAvg };