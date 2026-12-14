import type { Market, PlayerGameLog } from "./types.js";
import { teamTricode } from "./team-abbrev.js";
import { statValueRespectingSuspect } from "./game-log-suspect.js";

export function statValue(log: PlayerGameLog, market: Market): number | null {
  return statValueRespectingSuspect(log, market);
}

/** Last up to 10 games with Q1 stat present: fraction clearing the line. */
export function q1HitRateLast10(
  logs: PlayerGameLog[],
  market: Extract<Market, "q1pts" | "q1reb" | "q1ast">,
  line: number
): number | null {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let hits = 0;
  let n = 0;
  for (const g of sorted.slice(0, 10)) {
    const v = statValue(g, market);
    if (v == null) continue;
    n += 1;
    if (v >= line) hits += 1;
  }
  if (n < 3) return null;
  return hits / n;
}

/** Last up to 5 games with Q1 stat present: fraction clearing the line. */
export function q1HitRateLast5(
  logs: PlayerGameLog[],
  market: Extract<Market, "q1pts" | "q1reb" | "q1ast">,
  line: number
): number | null {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let hits = 0;
  let n = 0;
  for (const g of sorted.slice(0, 5)) {
    const v = statValue(g, market);
    if (v == null) continue;
    n += 1;
    if (v >= line) hits += 1;
  }
  if (n < 2) return null;
  return hits / n;
}

/** Season Q1 clears at line — "9/16" style numerator/denominator. */
export function q1SeasonHitFraction(
  logs: PlayerGameLog[],
  market: Extract<Market, "q1pts" | "q1reb" | "q1ast">,
  line: number
): { hits: number; total: number } | null {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let hits = 0;
  let total = 0;
  for (const g of sorted) {
    const v = statValue(g, market);
    if (v == null) continue;
    total += 1;
    if (v >= line) hits += 1;
  }
  if (total < 3) return null;
  return { hits, total };
}

/** Opponent tricode for each of the last-10 stat rows (MEM or @BOS), most recent first. */
export function opponentAbbrevForGameLog(g: PlayerGameLog): string {
  const abbr = g.opponent?.trim() ? teamTricode(g.opponent) : "?";
  return g.isHome === false ? `@${abbr}` : abbr;
}

export function lastTenOpponentAbbrevs(logs: PlayerGameLog[]): string[] {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  return sorted.slice(0, 10).map(opponentAbbrevForGameLog);
}

/** YYYY-MM-DD for each last-10 row, most recent first. */
export function lastTenGameLogDates(logs: PlayerGameLog[]): string[] {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  return sorted.slice(0, 10).map((g) => g.date);
}

/** Last up to 10 full-game stat clears (✓/✗), most recent first. */
export function lastTenVsLine(
  logs: PlayerGameLog[],
  market: Market,
  line: number
): ("hit" | "miss" | "na")[] {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  return sorted.slice(0, 10).map((g) => {
    const v = statValue(g, market);
    if (v == null) return "na";
    return v >= line ? "hit" : "miss";
  });
}

/** Last up to 5 games: did player clear the line? */
export function lastFiveVsLine(
  logs: PlayerGameLog[],
  market: Market,
  line: number
): ("hit" | "miss" | "na")[] {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  return sorted.slice(0, 5).map((g) => {
    const v = statValue(g, market);
    if (v == null) return "na";
    return v >= line ? "hit" : "miss";
  });
}

/** Season clears at line (numerator/denominator). */
export function seasonHitFractionAtLine(
  logs: PlayerGameLog[],
  market: Market,
  line: number
): { hits: number; total: number } | null {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let hits = 0;
  let total = 0;
  for (const g of sorted) {
    const v = statValue(g, market);
    if (v == null) continue;
    total += 1;
    if (v >= line) hits += 1;
  }
  if (total < 3) return null;
  return { hits, total };
}

/** Last-10 hit count at line (for headline copy). */
export function hitCountAtLineLast10(
  logs: PlayerGameLog[],
  market: Market,
  line: number
): { hits: number; total: number } | null {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let hits = 0;
  let total = 0;
  for (const g of sorted.slice(0, 10)) {
    const v = statValue(g, market);
    if (v == null) continue;
    total += 1;
    if (v >= line) hits += 1;
  }
  if (total < 3) return null;
  return { hits, total };
}

/** Full-game hit rate over last up to 10 games with stat data. */
export function hitRateAtLineLast10(
  logs: PlayerGameLog[],
  market: Market,
  line: number
): number | null {
  const ticks = lastTenVsLine(logs, market, line).filter((t) => t !== "na");
  if (ticks.length < 5) return null;
  const hits = ticks.filter((t) => t === "hit").length;
  return hits / ticks.length;
}