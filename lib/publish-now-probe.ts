import type { SlateGame } from "./types.js";
import {
  matchOddsEventIdForGame,
  type OddsEventRow,
} from "./odds-team-match.js";

export { matchOddsEventIdForGame, type OddsEventRow };
export { oddsTeamMatchesSlate, commenceTimeMatchesSlate } from "./odds-team-match.js";

export const PUBLISH_NOW_MIN_GAMES = 8;
export const PUBLISH_NOW_MAX_PROBE_GAMES = 3;

export type ProbedGameRow = {
  homeTeam: string;
  awayTeam: string;
  hasProps: boolean;
  eventId?: string;
};

/** True when AU bookmakers return at least one core player prop market. */
export function eventHasAuPlayerProps(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const e = data as {
    bookmakers?: { markets?: { key: string; outcomes?: unknown[] }[] }[];
  };
  const core = new Set([
    "player_points",
    "player_points_alternate",
    "player_rebounds",
    "player_rebounds_alternate",
    "player_assists",
    "player_assists_alternate",
  ]);
  for (const bm of e.bookmakers ?? []) {
    for (const m of bm.markets ?? []) {
      if (core.has(m.key) && (m.outcomes?.length ?? 0) > 0) return true;
    }
  }
  return false;
}

export function matchedSlateGamesForProbe(
  slate: SlateGame[],
  events: OddsEventRow[]
): SlateGame[] {
  const sorted = [...slate]
    .filter((g) => Boolean(matchOddsEventIdForGame(g, events)))
    .sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
  return sorted.slice(0, PUBLISH_NOW_MAX_PROBE_GAMES);
}

/**
 * After probe, count slate games with props listed (matched events on the board).
 */
export function countPropsListedGames(
  slate: SlateGame[],
  events: OddsEventRow[],
  probedHasAuProps: boolean
): { listed: number; total: number } {
  const total = slate.length;
  if (!probedHasAuProps) return { listed: 0, total };
  let listed = 0;
  for (const g of slate) {
    const id = matchOddsEventIdForGame(g, events);
    if (id) listed += 1;
  }
  return { listed, total };
}

export function publishNowRequiredCount(slateLength: number): number {
  return Math.min(PUBLISH_NOW_MIN_GAMES, slateLength);
}

export function publishNowProbeSkipMessage(listed: number, total: number): string {
  const need = publishNowRequiredCount(total);
  return `publish_now skipped: props listed for ${listed}/${total} games, need ${need}`;
}

export function publishNowReady(
  listed: number,
  slateLength: number,
  anyProbedHasProps = true
): boolean {
  if (!anyProbedHasProps) return false;
  return listed >= publishNowRequiredCount(slateLength);
}

/** Admin Home line under draft banner. */
export function formatPublishSkipAdminLine(opts: {
  probedGames: ProbedGameRow[];
  checkedAt: string;
  reason?: "props" | "credits" | "scheduled";
  listed?: number;
  total?: number;
}): string {
  const n = opts.probedGames.length;
  const tip = new Date(opts.checkedAt);
  const time = tip.toLocaleTimeString("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  if (opts.reason === "credits") {
    return `Card not published: not enough odds credits (checked ${n} games at ${time})`;
  }
  if (
    opts.reason === "props" &&
    opts.listed != null &&
    opts.total != null
  ) {
    const need = publishNowRequiredCount(opts.total);
    return `Card not published: props listed for ${opts.listed}/${opts.total} games, need ${need} (checked ${n} games at ${time})`;
  }
  return `Card not published: props not listed yet (checked ${n} games at ${time})`;
}