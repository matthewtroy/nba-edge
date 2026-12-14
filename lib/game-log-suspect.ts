import type { GameLogSuspectStat, Market, PlayerGameLog } from "./types.js";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "./q1-game-log-data.js";

export type { GameLogSuspectStat } from "./types.js";

export interface GameLogSuspectEntry {
  playerId: string;
  playerName?: string;
  gameId: string;
  date: string;
  stats: GameLogSuspectStat[];
}

export interface GameLogSuspectFile {
  updatedAt: string;
  entries: GameLogSuspectEntry[];
}

const Q1_KEY_TO_MARKET: Record<"q1Pts" | "q1Reb" | "q1Ast", GameLogSuspectStat> = {
  q1Pts: "q1pts",
  q1Reb: "q1reb",
  q1Ast: "q1ast",
};

export function marketUsesSuspectStat(market: Market, stat: GameLogSuspectStat): boolean {
  if (stat === "pts") return market === "pts" || market === "dd" || market === "td";
  return market === stat;
}

export function logHasSuspectForMarket(log: PlayerGameLog, market: Market): boolean {
  const stats = log.suspectStats;
  if (!stats?.length) return false;
  return stats.some((s) => marketUsesSuspectStat(market, s));
}

export function isTrustedForMarket(log: PlayerGameLog, market: Market): boolean {
  if (logHasSuspectForMarket(log, market)) return false;
  const v = statValueRespectingSuspect(log, market);
  return v != null;
}

function q1Key(market: GameLogSuspectStat): keyof PlayerGameLog | null {
  if (market === "q1pts") return "q1Pts";
  if (market === "q1reb") return "q1Reb";
  if (market === "q1ast") return "q1Ast";
  return null;
}

/** Raw stat read without suspect filtering (for detection only). */
export function rawStatOnLog(log: PlayerGameLog, stat: GameLogSuspectStat): number | null | undefined {
  if (stat === "pts") return log.pts;
  const key = q1Key(stat);
  if (!key) return undefined;
  const v = log[key];
  return typeof v === "number" ? v : v == null ? null : undefined;
}

export function detectSuspectStats(log: PlayerGameLog): GameLogSuspectStat[] {
  const out: GameLogSuspectStat[] = [];
  const fga = log.fga ?? 0;
  const fta = log.fta ?? 0;
  const pts = log.pts;
  if ((pts == null || pts === 0) && log.minutes >= 15 && fga + fta >= 3) {
    out.push("pts");
  } else if (pts != null && log.threes > 0 && pts < 3 * log.threes) {
    out.push("pts");
  }

  const fullGameData = (pts ?? 0) >= 3 || fga + fta >= 3;
  if (!Q1_PER_QUARTER_GAME_LOGS_TRUSTED && log.minutes >= 15 && fullGameData) {
    out.push("q1pts", "q1reb", "q1ast");
  } else if (log.source === "boxscore" && log.minutes >= 15 && Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
    const zeroOrNull = (v: number | null | undefined) => v == null || v === 0;
    const allQ1ZeroOrNull =
      zeroOrNull(log.q1Pts) && zeroOrNull(log.q1Reb) && zeroOrNull(log.q1Ast);
    if (allQ1ZeroOrNull && (pts ?? 0) >= 8) {
      out.push("q1pts", "q1reb", "q1ast");
    } else if (fullGameData) {
      if (log.q1Pts == null || log.q1Pts === 0) out.push("q1pts");
      if (log.q1Reb == null) out.push("q1reb");
      if (log.q1Ast == null) out.push("q1ast");
    }
  }
  return out;
}

export function stampSuspectStatsOnLog(log: PlayerGameLog): PlayerGameLog {
  const stats = detectSuspectStats(log);
  if (!stats.length) {
    const { suspectStats: _s, ...rest } = log;
    return rest;
  }
  return { ...log, suspectStats: [...new Set(stats)] };
}

export function stampSuspectStatsOnLogs(logs: PlayerGameLog[]): PlayerGameLog[] {
  return logs.map(stampSuspectStatsOnLog);
}

export function applyUnresolvedSuspectNulls(log: PlayerGameLog): PlayerGameLog {
  let next = { ...log };
  if (next.suspectStats?.includes("pts")) {
    next = { ...next, pts: null };
  }
  if (next.suspectStats?.includes("q1pts")) next = { ...next, q1Pts: undefined };
  if (next.suspectStats?.includes("q1reb")) next = { ...next, q1Reb: undefined };
  if (next.suspectStats?.includes("q1ast")) next = { ...next, q1Ast: undefined };
  return next;
}

export function finalizeSuspectLogs(logs: PlayerGameLog[]): PlayerGameLog[] {
  return stampSuspectStatsOnLogs(logs).map(applyUnresolvedSuspectNulls);
}

export function statValueRespectingSuspect(log: PlayerGameLog, market: Market): number | null {
  if (logHasSuspectForMarket(log, market)) return null;
  switch (market) {
    case "pts":
      return log.pts ?? null;
    case "reb":
      return log.reb;
    case "ast":
      return log.ast;
    case "3pm":
      return log.threes;
    case "q1pts":
      return log.q1Pts ?? null;
    case "q1reb":
      return log.q1Reb ?? null;
    case "q1ast":
      return log.q1Ast ?? null;
    case "dd": {
      if (log.pts == null) return null;
      const cats = [log.pts >= 10, log.reb >= 10, log.ast >= 10].filter(Boolean).length;
      return cats >= 2 ? 1 : 0;
    }
    case "td": {
      if (log.pts == null) return null;
      const cats = [log.pts >= 10, log.reb >= 10, log.ast >= 10].filter(Boolean).length;
      return cats >= 3 ? 1 : 0;
    }
    default:
      return null;
  }
}

export function suspectEntriesFromCache(
  cache: Record<string, { logs: PlayerGameLog[]; playerName?: string }>,
  playerIds?: Set<string>
): GameLogSuspectEntry[] {
  const entries: GameLogSuspectEntry[] = [];
  for (const [playerId, row] of Object.entries(cache)) {
    if (playerIds && !playerIds.has(playerId)) continue;
    for (const log of row.logs) {
      if (!log.suspectStats?.length) continue;
      entries.push({
        playerId,
        playerName: row.playerName,
        gameId: log.gameId,
        date: log.date,
        stats: [...log.suspectStats],
      });
    }
  }
  return entries;
}

export function legLastTenIncludesSuspect(
  logs: PlayerGameLog[],
  market: Market
): GameLogSuspectEntry | null {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  for (const g of sorted.slice(0, 10)) {
    if (logHasSuspectForMarket(g, market)) {
      return {
        playerId: "",
        gameId: g.gameId,
        date: g.date,
        stats: (g.suspectStats ?? []).filter((s) => marketUsesSuspectStat(market, s)),
      };
    }
  }
  return null;
}