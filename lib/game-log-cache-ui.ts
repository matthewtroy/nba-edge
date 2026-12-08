import type { InjuryEntry, PlayerGameLog } from "./types.js";
import { stampLegacyLogSources } from "./game-log-normalize.js";
import type { LegRowReasonOpts } from "./leg-row-reasons.js";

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

export function namesByPlayerFromCache(
  cache: GameLogCacheFile | null | undefined
): Map<string, string> {
  const map = new Map<string, string>();
  if (!cache) return map;
  for (const [id, row] of Object.entries(cache)) {
    if (row?.playerName) map.set(id, row.playerName);
  }
  return map;
}

export function positionsByPlayerFromCache(
  cache: GameLogCacheFile | null | undefined
): Map<string, string> {
  const map = new Map<string, string>();
  if (!cache) return map;
  for (const [id, row] of Object.entries(cache)) {
    if (row?.position) map.set(id, row.position);
  }
  return map;
}

export function legRowReasonInjuryOpts(
  liveInjuries: InjuryEntry[],
  injuriesAtTip: InjuryEntry[] | undefined,
  cache: GameLogCacheFile | null | undefined
): LegRowReasonOpts | undefined {
  if (!injuriesAtTip?.length || !cache) return undefined;
  const logsByPlayer = logsByPlayerFromCache(cache);
  if (!logsByPlayer.size) return undefined;
  return { liveInjuries, injuriesAtTip, logsByPlayer, cache };
}