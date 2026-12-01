import type { PlayerGameLog } from "./types.js";
import { stampLegacyLogSources } from "./game-log-normalize.js";

export interface CachedGameLogUi {
  fetchedAt: string;
  headshot: string;
  logs: PlayerGameLog[];
  version?: number;
  playerName?: string;
  position?: string;
  teamId?: string;
}

export type GameLogCacheFile = Record<string, CachedGameLogUi>;

export function logsByPlayerFromCache(
  cache: GameLogCacheFile | null | undefined
): Map<string, PlayerGameLog[]> {
  const map = new Map<string, PlayerGameLog[]>();
  if (!cache) return map;
  for (const [id, row] of Object.entries(cache)) {
    if (!row?.logs?.length) continue;
    map.set(id, stampLegacyLogSources(row.logs));
  }
  return map;
}

export function teamPlayerIdsByTeamFromCache(
  cache: GameLogCacheFile | null | undefined
): Map<string, string[]> {
  const byTeam = new Map<string, Set<string>>();
  if (!cache) return new Map();
  for (const [id, row] of Object.entries(cache)) {
    const teamId = row.teamId;
    if (!teamId) continue;
    const set = byTeam.get(teamId) ?? new Set<string>();
    set.add(id);
    byTeam.set(teamId, set);
  }
  const out = new Map<string, string[]>();
  for (const [teamId, set] of byTeam) {
    out.set(teamId, [...set]);
  }
  return out;
}