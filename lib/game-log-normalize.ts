import type { PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { finalizeSuspectLogs } from "./game-log-suspect.js";

function preferPlayerGameLog(a: PlayerGameLog, b: PlayerGameLog): PlayerGameLog {
  const sourceRank = (g: PlayerGameLog) =>
    g.source === "boxscore" ? 2 : g.source === "espn" ? 1 : 0;
  const ra = sourceRank(a);
  const rb = sourceRank(b);
  if (ra !== rb) return ra > rb ? a : b;
  return b.minutes >= a.minutes ? b : a;
}

/** Collapse duplicate rows per ESPN game id (cache merge / reweight must not inflate samples). */
export function dedupePlayerGameLogsByGameId(logs: PlayerGameLog[]): PlayerGameLog[] {
  const byId = new Map<string, PlayerGameLog>();
  const withoutId: PlayerGameLog[] = [];
  for (const g of logs) {
    const id = g.gameId?.trim();
    if (!id) {
      withoutId.push(g);
      continue;
    }
    const prev = byId.get(id);
    byId.set(id, prev ? preferPlayerGameLog(prev, g) : g);
  }
  return [...byId.values(), ...withoutId].sort((a, b) => b.date.localeCompare(a.date));
}

/** Legacy data-branch rows predate `source`; treat unset as ESPN player API. */
export function stampLegacyLogSources(logs: PlayerGameLog[]): PlayerGameLog[] {
  return logs.map((g) => {
    if (g.source === "boxscore") return g;
    if (g.source === "espn") return g;
    return { ...g, source: "espn" as const };
  });
}

export function modelRatesLogCount(logs: PlayerGameLog[]): number {
  return logsForModelRates(stampLegacyLogSources(logs)).length;
}

export function normalizeLogsForPlayer(logs: PlayerGameLog[]): PlayerGameLog[] {
  return finalizeSuspectLogs(dedupePlayerGameLogsByGameId(stampLegacyLogSources(logs)));
}