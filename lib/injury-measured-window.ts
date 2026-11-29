import type { PlayerGameLog } from "./types.js";
import { logsOutsideRateWindow } from "./rate-window.js";

export const RECENT_WITHOUT_SKIP = 3;
export const RECENT_WITHOUT_WINDOW = 5;

/** Injured player absent for this game (did not log a row). */
export function injuryAbsentInGame(
  injuredGameIds: Set<string>,
  injuredId: string,
  gameId: string,
  logs: Map<string, PlayerGameLog[]>
): boolean {
  const injuredLogs = logs.get(injuredId) ?? [];
  const played = injuredLogs.some((g) => g.gameId === gameId);
  return !played;
}

export function gamesWithoutInjuredOutsideWindow(
  tmLogs: PlayerGameLog[],
  injuredId: string,
  injuredGameIds: Set<string>,
  logs: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const outside = logsOutsideRateWindow(tmLogs);
  return outside.filter((g) =>
    injuryAbsentInGame(injuredGameIds, injuredId, g.gameId, logs)
  );
}

export function gamesWithInjuredOutsideWindow(
  tmLogs: PlayerGameLog[],
  injuredGameIds: Set<string>
): PlayerGameLog[] {
  const outside = logsOutsideRateWindow(tmLogs);
  return outside.filter((g) => injuredGameIds.has(g.gameId));
}

/** True when recent form already reflects absence (≥3 of last 5 without injured). */
export function recentFormAlreadyWithout(
  tmLogs: PlayerGameLog[],
  injuredId: string,
  injuredGameIds: Set<string>,
  logs: Map<string, PlayerGameLog[]>
): boolean {
  const recent = [...tmLogs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT_WITHOUT_WINDOW);
  let without = 0;
  for (const g of recent) {
    if (injuryAbsentInGame(injuredGameIds, injuredId, g.gameId, logs)) without += 1;
  }
  return without >= RECENT_WITHOUT_SKIP;
}