import type { GameLogCacheFile } from "./game-log-cache.js";
import { GAME_LOG_CACHE_VERSION, cachePlayerMeta } from "./game-log-cache.js";
import type { RostersFile } from "./rosters-file.js";

export function backfillGameLogCacheFromRosters(
  cache: GameLogCacheFile,
  rosters: RostersFile | null | undefined
): number {
  if (!rosters?.players?.length) return 0;
  const byId = new Map(rosters.players.map((p) => [p.playerId, p]));
  let n = 0;
  for (const id of Object.keys(cache)) {
    const row = cache[id];
    const meta = byId.get(id);
    if (!row?.logs?.length || !meta) continue;
    const needsName = !row.playerName?.trim();
    const needsPos = !row.position?.trim();
    const needsTeam = !row.teamId?.trim();
    if (!needsName && !needsPos && !needsTeam) continue;
    cachePlayerMeta(cache, id, {
      playerName: needsName ? meta.name : row.playerName,
      position: needsPos ? meta.position : row.position,
      teamId: needsTeam ? meta.teamId : row.teamId,
    });
    row.version = Math.max(row.version ?? 1, GAME_LOG_CACHE_VERSION);
    n += 1;
  }
  return n;
}