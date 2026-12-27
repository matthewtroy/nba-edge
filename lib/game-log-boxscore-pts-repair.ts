import { fetchSummary } from "../scripts/fetch/espn.js";
import { parseBoxscorePlayerLogs } from "../scripts/espn-parse.js";
import type { PlayerGameLog } from "./types.js";
import { detectSuspectStats, stampSuspectStatsOnLog } from "./game-log-suspect.js";

function teamIdsFromSummary(summary: unknown): { homeTeamId: string; awayTeamId: string } | null {
  const data = summary as {
    header?: {
      competitions?: {
        competitors?: { homeAway?: string; team?: { id: string } }[];
      }[];
    };
  };
  const competitors = data.header?.competitions?.[0]?.competitors ?? [];
  let homeTeamId: string | undefined;
  let awayTeamId: string | undefined;
  for (const c of competitors) {
    const id = c.team?.id;
    if (!id) continue;
    if (c.homeAway === "home") homeTeamId = id;
    if (c.homeAway === "away") awayTeamId = id;
  }
  if (!homeTeamId || !awayTeamId) return null;
  return { homeTeamId, awayTeamId };
}

function mergePtsFromBoxscore(log: PlayerGameLog, box: PlayerGameLog): PlayerGameLog {
  if (box.pts == null || box.pts <= 0) return log;
  let next: PlayerGameLog = {
    ...log,
    pts: box.pts,
    source: log.source ?? box.source,
  };
  if (box.fga != null) next.fga = box.fga;
  if (box.fta != null) next.fta = box.fta;
  if (box.reb != null && log.reb === 0) next.reb = box.reb;
  if (box.ast != null && log.ast === 0) next.ast = box.ast;
  if (next.suspectStats) {
    next.suspectStats = next.suspectStats.filter((s) => s !== "pts");
    if (!next.suspectStats.length) delete next.suspectStats;
  }
  return stampSuspectStatsOnLog(next);
}

/** Resolve missing pts from ESPN boxscore summary (same source as pipeline boxscores). */
export async function tryResolvePtsFromBoxscoreSummary(
  playerId: string,
  log: PlayerGameLog
): Promise<PlayerGameLog> {
  if (!detectSuspectStats(log).includes("pts")) return log;
  if (!log.gameId || !log.date) return log;
  try {
    const summary = await fetchSummary(log.gameId);
    const teams = teamIdsFromSummary(summary);
    if (!teams) return log;
    const plays = (summary as { plays?: unknown }).plays;
    const rows = parseBoxscorePlayerLogs(summary, plays, {
      gameId: log.gameId,
      date: log.date.slice(0, 10),
      homeTeamId: teams.homeTeamId,
      awayTeamId: teams.awayTeamId,
    });
    const hit = rows.find((r) => r.playerId === playerId);
    if (!hit) return log;
    return mergePtsFromBoxscore(log, hit.log);
  } catch {
    return log;
  }
}