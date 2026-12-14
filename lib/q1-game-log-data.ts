/**
 * Per-quarter stats in game-log cache and ESPN settle boxes.
 * ESPN player game logs have no Q1 columns; Q1 from ESPN summary PBP is unreliable.
 */
export const Q1_PER_QUARTER_GAME_LOGS_TRUSTED = false;

export const Q1_GAME_LOG_DATA_ADMIN_NOTE =
  "Q1 data source unavailable";

export function isQ1Market(market: string): boolean {
  return market === "q1pts" || market === "q1reb" || market === "q1ast";
}

/** Product surfaces (Picks tab, Q1 multis, Q1 SGMs) — code paths stay; UI gated here. */
export function q1ProductSurfacesEnabled(): boolean {
  return Q1_PER_QUARTER_GAME_LOGS_TRUSTED;
}

export function stripUntrustedGameLogQ1(log: import("./types.js").PlayerGameLog): import("./types.js").PlayerGameLog {
  if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return log;
  const next = { ...log };
  delete next.q1Pts;
  delete next.q1Reb;
  delete next.q1Ast;
  const stats = next.suspectStats?.filter((s) => !s.startsWith("q1"));
  if (stats?.length) next.suspectStats = stats;
  else delete next.suspectStats;
  return next;
}

/** Box settle Q1: only when trusted and all three stats are present (never coalesce 0). */
export function trustedBoxQ1FromLog(
  log: import("./types.js").PlayerGameLog
): { pts: number; reb: number; ast: number } | undefined {
  if (!Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return undefined;
  const { q1Pts, q1Reb, q1Ast } = log;
  if (q1Pts == null || q1Reb == null || q1Ast == null) return undefined;
  return { pts: q1Pts, reb: q1Reb, ast: q1Ast };
}