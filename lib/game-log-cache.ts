import path from "path";
import { atomicWriteJsonSync, readJsonFile } from "./atomic-json.js";
import type { PlayerGameLog } from "./types.js";
import { parseGameLogsFromEspn } from "../scripts/espn-parse.js";
import { mergePlayerGameLogsPreferEspn } from "./baseline.js";
import {
  modelRatesLogCount,
  dedupePlayerGameLogsByGameId,
  normalizeLogsForPlayer,
  stampLegacyLogSources,
} from "./game-log-normalize.js";

export {
  dedupePlayerGameLogsByGameId,
  modelRatesLogCount,
  normalizeLogsForPlayer,
  stampLegacyLogSources,
} from "./game-log-normalize.js";

/** Bump when ESPN parse mapping changes (invalidates stale cached rows). */
export const GAME_LOG_CACHE_VERSION = 6;

export interface CachedGameLog {
  fetchedAt: string;
  headshot: string;
  logs: PlayerGameLog[];
  version?: number;
  playerName?: string;
  position?: string;
  teamId?: string;
}

export type GameLogCacheFile = Record<string, CachedGameLog>;

const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function gameLogCachePath(outDir: string): string {
  return path.join(outDir, "game-log-cache.json");
}

export function loadGameLogCache(
  outDir: string,
  opts?: { baseline?: GameLogCacheFile }
): GameLogCacheFile {
  try {
    const raw = readJsonFile<GameLogCacheFile>(gameLogCachePath(outDir), {});
    for (const row of Object.values(raw)) {
      row.logs = stampLegacyLogSources(row.logs);
    }
    return raw;
  } catch {
    if (opts?.baseline) return opts.baseline;
    throw new Error(`corrupt game-log-cache at ${gameLogCachePath(outDir)}`);
  }
}

export function saveGameLogCache(outDir: string, cache: GameLogCacheFile): void {
  atomicWriteJsonSync(gameLogCachePath(outDir), cache);
}

export function getCachedLogs(
  cache: GameLogCacheFile,
  athleteId: string,
  now: Date
): PlayerGameLog[] | undefined {
  const row = cache[athleteId];
  if (!row) return undefined;
  if ((row.version ?? 1) < GAME_LOG_CACHE_VERSION) return undefined;
  const age = now.getTime() - new Date(row.fetchedAt).getTime();
  if (age > MAX_AGE_MS) return undefined;
  const logs = normalizeLogsForPlayer(row.logs);
  if (modelRatesLogCount(logs) < 3) return undefined;
  return logs;
}

export function cacheLogsFromRaw(
  cache: GameLogCacheFile,
  athleteId: string,
  logRaw: unknown,
  headshot: string,
  now: Date,
  playerTeamId?: string,
  meta?: { playerName?: string; position?: string }
): PlayerGameLog[] {
  const espnLogs = dedupePlayerGameLogsByGameId(
    parseGameLogsFromEspn(logRaw, headshot, playerTeamId).map((g) => ({
      ...g,
      source: "espn" as const,
    }))
  );
  const prior = stampLegacyLogSources(cache[athleteId]?.logs ?? []);
  // Version/age refresh must not wipe boxscore-only season games — merge per gameId.
  const logs = normalizeLogsForPlayer(
    mergePlayerGameLogsPreferEspn([...prior, ...espnLogs])
  );
  const prev = cache[athleteId];
  cache[athleteId] = {
    fetchedAt: now.toISOString(),
    headshot: headshot || prev?.headshot || "",
    logs,
    version: GAME_LOG_CACHE_VERSION,
    teamId: playerTeamId ?? prev?.teamId,
    playerName: meta?.playerName ?? prev?.playerName,
    position: meta?.position ?? prev?.position,
  };
  return logs;
}

export function cachePlayerMeta(
  cache: GameLogCacheFile,
  athleteId: string,
  meta: { playerName?: string; position?: string; teamId?: string }
): void {
  const row = cache[athleteId];
  if (!row) return;
  if (meta.playerName) row.playerName = meta.playerName;
  if (meta.position) row.position = meta.position;
  if (meta.teamId) row.teamId = meta.teamId;
  row.version = Math.max(row.version ?? 1, GAME_LOG_CACHE_VERSION);
}