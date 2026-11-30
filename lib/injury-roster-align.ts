import type { InjuryEntry, SlateGame } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import { buildRosterIndex, resolveInjuryPlayerId, type RosterIndex } from "./injury-match.js";
import {
  readRostersFromDataBranch,
  rosterIndexFromFile,
  type RostersFile,
} from "./rosters-file.js";
import { BACKTEST_REPO_ROOT, tryFromDataBranch } from "./backtest-data-read.js";
import {
  gameLogCachePath,
  loadGameLogCache,
  type GameLogCacheFile,
} from "./game-log-cache.js";
import fs from "fs";

export function slateByTeamId(games: SlateGame[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of games) {
    m.set(g.homeTeamId, g.id);
    m.set(g.awayTeamId, g.id);
  }
  return m;
}

function loadCacheForAlign(): GameLogCacheFile | null {
  const local = gameLogCachePath(`${BACKTEST_REPO_ROOT}/public/data`);
  if (fs.existsSync(local)) return loadGameLogCache(`${BACKTEST_REPO_ROOT}/public/data`);
  const branch = tryFromDataBranch("public/data/game-log-cache.json");
  if (!branch) return null;
  try {
    return JSON.parse(branch) as GameLogCacheFile;
  } catch {
    return null;
  }
}

function teamFromGameLogCache(
  cache: GameLogCacheFile,
  playerId: string,
  playerName: string
): { teamId: string; teamName: string } | null {
  const row = cache[playerId];
  const teamId = row?.teamId ?? row?.logs?.[0]?.teamId;
  if (!teamId) {
    const nameKey = normalizePlayerName(playerName);
    for (const [id, c] of Object.entries(cache)) {
      if (normalizePlayerName(c.playerName ?? "") !== nameKey) continue;
      const tid = c.teamId ?? c.logs?.[0]?.teamId;
      if (tid) return { teamId: tid, teamName: "" };
      void id;
    }
    return null;
  }
  return { teamId, teamName: "" };
}

function resolvePlayerOnSlate(
  inj: InjuryEntry,
  index: RosterIndex,
  rosters: RostersFile
): (typeof rosters.players)[0] | null {
  const globalId = index.idByName.get(normalizePlayerName(inj.playerName));
  if (globalId) {
    const row = rosters.players.find((p) => p.playerId === globalId);
    if (row) return row;
  }
  const scopedId = resolveInjuryPlayerId(inj, index);
  if (scopedId) {
    const row = rosters.players.find((p) => p.playerId === scopedId);
    if (row) return row;
  }
  return null;
}

function alignFromGameLogCache(
  inj: InjuryEntry,
  cache: GameLogCacheFile | null,
  games: SlateGame[]
): InjuryEntry {
  if (!cache) return inj;
  const cacheTeam = teamFromGameLogCache(cache, inj.playerId, inj.playerName);
  if (!cacheTeam?.teamId || cacheTeam.teamId === inj.teamId) return inj;
  const byTeam = slateByTeamId(games);
  const teamName =
    games.find((g) => g.homeTeamId === cacheTeam.teamId)?.homeTeam ??
    games.find((g) => g.awayTeamId === cacheTeam.teamId)?.awayTeam ??
    inj.teamName;
  return {
    ...inj,
    teamId: cacheTeam.teamId,
    teamName,
    gameId: byTeam.get(cacheTeam.teamId) ?? inj.gameId,
  };
}

/** Re-assign team/game from global roster when slate injuries.json has wrong teamId (PIT playbook fix). */
export function alignInjuryEntriesToSlateRoster(
  injuries: InjuryEntry[],
  games: SlateGame[],
  rosters: RostersFile | null | undefined
): InjuryEntry[] {
  if (!injuries.length) return injuries;
  const file = rosters ?? readRostersFromDataBranch(BACKTEST_REPO_ROOT);
  if (!file?.players?.length) return injuries;
  const index = rosterIndexFromFile(file);
  const byTeam = slateByTeamId(games);
  const cache = loadCacheForAlign();
  return injuries.map((inj) => {
    let row = alignFromGameLogCache(inj, cache, games);
    const rosterRow = resolvePlayerOnSlate(row, index, file);
    if (!rosterRow) return row;
    const gameId = byTeam.get(rosterRow.teamId) ?? row.gameId;
    return {
      ...row,
      playerId: rosterRow.playerId,
      teamId: rosterRow.teamId,
      teamName: rosterRow.teamName,
      gameId: gameId || row.gameId,
    };
  });
}

export function rosterTeamMismatchCount(
  injuries: InjuryEntry[],
  _rosters: RostersFile | null
): number {
  const cache = loadCacheForAlign();
  if (!cache || !injuries.length) return 0;
  let checked = 0;
  let n = 0;
  for (const inj of injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const fromCache = teamFromGameLogCache(cache, inj.playerId, inj.playerName);
    if (!fromCache?.teamId || !inj.teamId) continue;
    checked += 1;
    if (fromCache.teamId !== inj.teamId) n += 1;
  }
  if (checked < 4) return 0;
  return n;
}

function isOutOrDoubtful(status: string): boolean {
  const s = status.toLowerCase();
  return s === "out" || s === "doubtful";
}