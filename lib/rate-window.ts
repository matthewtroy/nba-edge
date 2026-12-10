import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { logsForModelRates } from "./baseline.js";

type RateStat = "pts" | "reb" | "ast" | "threes";

const RATE_WINDOW_GAMES = 10;
export const WINSOR_PERCENTILE = 0.9;

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[idx]!;
}

function statValue(g: PlayerGameLog, stat: RateStat): number {
  if (stat === "threes") return g.threes;
  if (stat === "pts") return coalescePts(g.pts);
  return g[stat];
}

/** Cap single-game stat at the player's 90th percentile (season logs used for rates). */
export function winsorizedModelLogs(logs: PlayerGameLog[]): PlayerGameLog[] {
  const played = logsForModelRates(logs);
  if (played.length < 3) return played;
  const caps: Record<RateStat, number> = {
    pts: percentile(
      played.map((g) => coalescePts(g.pts)),
      WINSOR_PERCENTILE
    ),
    reb: percentile(
      played.map((g) => g.reb),
      WINSOR_PERCENTILE
    ),
    ast: percentile(
      played.map((g) => g.ast),
      WINSOR_PERCENTILE
    ),
    threes: percentile(
      played.map((g) => g.threes),
      WINSOR_PERCENTILE
    ),
  };
  return played.map((g) => ({
    ...g,
    pts: Math.min(coalescePts(g.pts), caps.pts),
    reb: Math.min(g.reb, caps.reb),
    ast: Math.min(g.ast, caps.ast),
    threes: Math.min(g.threes, caps.threes),
  }));
}

/** Game ids in the blended L5/L10/season rate window (most recent games). */
export function rateWindowGameIds(logs: PlayerGameLog[]): Set<string> {
  const played = winsorizedModelLogs(logs);
  const ids = new Set<string>();
  for (const g of played.slice(0, RATE_WINDOW_GAMES)) ids.add(g.gameId);
  return ids;
}

export function logsOutsideRateWindow(logs: PlayerGameLog[]): PlayerGameLog[] {
  const window = rateWindowGameIds(logs);
  return [...logs].filter((g) => !window.has(g.gameId));
}