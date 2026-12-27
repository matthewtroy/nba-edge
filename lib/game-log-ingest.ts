import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "./game-log-cache.js";
import { parseGameLogsFromEspn, parseQ1FromPlays } from "../scripts/espn-parse.js";
import { fetchPlayerGameLog, fetchSummary } from "../scripts/fetch/espn.js";
import { mapPool } from "../scripts/lib/concurrency.js";
import {
  type GameLogSuspectFile,
  type GameLogSuspectStat,
  applyUnresolvedSuspectNulls,
  detectSuspectStats,
  finalizeSuspectLogs,
  stampSuspectStatsOnLog,
  suspectEntriesFromCache,
} from "./game-log-suspect.js";
import type { PlayerGameLog } from "./types.js";
import { mergePlayerGameLogsPreferEspn } from "./baseline.js";
import {
  normalizeLogsForPlayer,
  stampLegacyLogSources,
} from "./game-log-normalize.js";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "./q1-game-log-data.js";
import { repairPtsFromShotVolume } from "./game-log-pts-repair.js";

export function gameLogSuspectPath(outDir: string): string {
  return path.join(outDir, "game-log-suspect.json");
}

export function loadGameLogSuspectFile(outDir: string): GameLogSuspectFile {
  const p = gameLogSuspectPath(outDir);
  if (!fs.existsSync(p)) {
    return { updatedAt: new Date(0).toISOString(), entries: [] };
  }
  return JSON.parse(fs.readFileSync(p, "utf8")) as GameLogSuspectFile;
}

export function writeGameLogSuspectFile(outDir: string, file: GameLogSuspectFile): void {
  fs.writeFileSync(gameLogSuspectPath(outDir), JSON.stringify(file, null, 2));
}

function withoutStat(stats: GameLogSuspectStat[], drop: GameLogSuspectStat): GameLogSuspectStat[] {
  return stats.filter((s) => s !== drop);
}

function mergeEspnRowIntoLog(log: PlayerGameLog, espn: PlayerGameLog): PlayerGameLog {
  const next = { ...log };
  if (espn.pts != null && espn.pts > 0) {
    next.pts = espn.pts;
    if (next.suspectStats) next.suspectStats = withoutStat(next.suspectStats, "pts");
  }
  if (espn.fga != null) next.fga = espn.fga;
  if (espn.fta != null) next.fta = espn.fta;
  if (espn.fg3a != null) next.fg3a = espn.fg3a;
  if (espn.started === true || espn.started === false) next.started = espn.started;
  if (!next.suspectStats?.length) delete next.suspectStats;
  return stampSuspectStatsOnLog(next);
}

async function fetchAndMergeEspnPlayerLogs(
  playerId: string,
  logs: PlayerGameLog[],
  teamId?: string
): Promise<PlayerGameLog[]> {
  try {
    const raw = await fetchPlayerGameLog(playerId);
    const espnRows = parseGameLogsFromEspn(raw, "", teamId).map((g) => ({
      ...g,
      source: "espn" as const,
    }));
    return mergePlayerGameLogsPreferEspn([...stampLegacyLogSources(logs), ...espnRows]);
  } catch {
    return logs;
  }
}

async function tryResolveFromEspnPlayerLog(
  playerId: string,
  log: PlayerGameLog,
  teamId?: string,
  mergedHistory?: PlayerGameLog[]
): Promise<PlayerGameLog> {
  const suspects = detectSuspectStats(log);
  if (!suspects.length) return log;
  try {
    const match =
      mergedHistory?.find((g) => g.gameId === log.gameId) ??
      parseGameLogsFromEspn(await fetchPlayerGameLog(playerId), "", teamId).find(
        (g) => g.gameId === log.gameId
      );
    if (!match) return log;
    return mergeEspnRowIntoLog(log, match);
  } catch {
    return log;
  }
}

async function tryResolveQ1FromSummaryForPlayer(
  playerId: string,
  log: PlayerGameLog
): Promise<PlayerGameLog> {
  if (!Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return log;
  const q1Suspect = detectSuspectStats(log).some((s) => s.startsWith("q1"));
  if (!q1Suspect) return log;
  try {
    const summary = await fetchSummary(log.gameId);
    const plays = (summary as { plays?: unknown }).plays;
    if (!plays || !Array.isArray(plays)) return log;
    const q1 = parseQ1FromPlays(plays as Parameters<typeof parseQ1FromPlays>[0], playerId);
    const allZero = q1.pts === 0 && q1.reb === 0 && q1.ast === 0;
    const fullGame = (log.pts ?? 0) >= 3 || (log.fga ?? 0) + (log.fta ?? 0) >= 3;
    if (allZero && fullGame && log.minutes >= 15) return log;
    let next: PlayerGameLog = {
      ...log,
      q1Pts: q1.pts,
      q1Reb: q1.reb,
      q1Ast: q1.ast,
    };
    if (next.suspectStats) {
      next.suspectStats = next.suspectStats.filter((s) => !s.startsWith("q1"));
      if (!next.suspectStats.length) delete next.suspectStats;
    }
    return stampSuspectStatsOnLog(next);
  } catch {
    return log;
  }
}

export async function validateAndRepairPlayerLogs(
  playerId: string,
  logs: PlayerGameLog[],
  opts?: { teamId?: string; network?: boolean }
): Promise<PlayerGameLog[]> {
  const network = opts?.network !== false;
  let rows = mergePlayerGameLogsPreferEspn(stampLegacyLogSources(logs));
  rows = rows.map((g) => stampSuspectStatsOnLog(g));
  if (!network) return finalizeSuspectLogs(rows);

  const needsEspnFetch = rows.some((g) => detectSuspectStats(g).includes("pts"));
  const mergedHistory = needsEspnFetch
    ? await fetchAndMergeEspnPlayerLogs(playerId, rows, opts?.teamId)
    : rows;
  if (needsEspnFetch) {
    const byGame = new Map(mergedHistory.map((g) => [g.gameId, g]));
    rows = rows.map((g) => byGame.get(g.gameId) ?? g);
    for (const g of mergedHistory) {
      if (!rows.some((r) => r.gameId === g.gameId)) rows.push(g);
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
  }

  const repaired: PlayerGameLog[] = [];
  for (const log of rows) {
    let next = log;
    if (detectSuspectStats(next).includes("pts")) {
      const repaired = repairPtsFromShotVolume(next);
      if (repaired) next = repaired;
    }
    if (detectSuspectStats(next).includes("pts")) {
      next = await tryResolveFromEspnPlayerLog(
        playerId,
        next,
        opts?.teamId,
        mergedHistory
      );
    }
    if (detectSuspectStats(next).some((s) => s.startsWith("q1"))) {
      next = await tryResolveQ1FromSummaryForPlayer(playerId, next);
    }
    repaired.push(applyUnresolvedSuspectNulls(stampSuspectStatsOnLog(next)));
  }
  return mergePlayerGameLogsPreferEspn(repaired);
}

export async function validateGameLogCacheSuspects(
  outDir: string,
  cache: GameLogCacheFile,
  opts?: {
    playerIds?: Set<string>;
    concurrency?: number;
    network?: boolean;
    now?: Date;
  }
): Promise<{ repairedPlayers: number; suspectCount: number }> {
  const concurrency = opts?.concurrency ?? 3;
  const network = opts?.network !== false;
  const ids = opts?.playerIds ?? new Set(Object.keys(cache));
  const tasks = [...ids].filter((id) => cache[id]?.logs?.length);

  let repairedPlayers = 0;
  await mapPool(tasks, concurrency, async (playerId) => {
    const row = cache[playerId];
    if (!row) return;
    const before = JSON.stringify(row.logs);
    const logs = await validateAndRepairPlayerLogs(playerId, row.logs, {
      teamId: row.teamId,
      network,
    });
    row.logs = logs;
    if (JSON.stringify(logs) !== before) repairedPlayers += 1;
  });

  const entries = suspectEntriesFromCache(cache, ids);
  writeGameLogSuspectFile(outDir, {
    updatedAt: (opts?.now ?? new Date()).toISOString(),
    entries,
  });
  return { repairedPlayers, suspectCount: entries.length };
}