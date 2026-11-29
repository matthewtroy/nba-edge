/** Team points-per-game from ESPN scoreboard final game scores (not player logs). */

export interface TeamPpgRow {
  pointsFor: number;
  games: number;
}

export function parseFinalTeamScoresFromScoreboard(
  raw: unknown
): { teamId: string; points: number; gameId: string }[] {
  const data = raw as {
    events?: {
      id: string;
      status?: { type?: { state?: string; name?: string } };
      competitions?: {
        competitors?: {
          homeAway: string;
          score?: string;
          team?: { id: string };
        }[];
      }[];
    }[];
  };
  const out: { teamId: string; points: number; gameId: string }[] = [];
  for (const ev of data.events ?? []) {
    const state = ev.status?.type?.state ?? "";
    const name = (ev.status?.type?.name ?? "").toLowerCase();
    if (state !== "post" && !name.includes("final")) continue;
    const comp = ev.competitions?.[0];
    for (const c of comp?.competitors ?? []) {
      const teamId = c.team?.id;
      if (!teamId) continue;
      const pts = Number(c.score);
      if (!Number.isFinite(pts)) continue;
      out.push({ teamId, points: pts, gameId: ev.id });
    }
  }
  return out;
}

export function mergeTeamPpgRows(
  base: Map<string, TeamPpgRow>,
  finals: { teamId: string; points: number; gameId: string }[],
  seenGameIds: Set<string>
): void {
  for (const row of finals) {
    const key = `${row.gameId}|${row.teamId}`;
    if (seenGameIds.has(key)) continue;
    seenGameIds.add(key);
    const cur = base.get(row.teamId) ?? { pointsFor: 0, games: 0 };
    cur.pointsFor += row.points;
    cur.games += 1;
    base.set(row.teamId, cur);
  }
}

export function teamPpgFromRow(row: TeamPpgRow | undefined): number | undefined {
  if (!row || row.games < 5) return undefined;
  return row.pointsFor / row.games;
}

export type TeamPpgCacheFile = {
  version: 1;
  seen: string[];
  teams: Record<string, TeamPpgRow>;
  updatedAt: string;
};

export function emptyTeamPpgCache(now: Date): TeamPpgCacheFile {
  return { version: 1, seen: [], teams: {}, updatedAt: now.toISOString() };
}

export function applyScoreboardsToTeamPpgCache(
  cache: TeamPpgCacheFile,
  boards: unknown[]
): TeamPpgCacheFile {
  const seen = new Set(cache.seen);
  const teams = new Map<string, TeamPpgRow>(
    Object.entries(cache.teams).map(([k, v]) => [k, { ...v }])
  );
  for (const board of boards) {
    mergeTeamPpgRows(teams, parseFinalTeamScoresFromScoreboard(board), seen);
  }
  return {
    version: 1,
    seen: [...seen].slice(-8000),
    teams: Object.fromEntries(teams),
    updatedAt: new Date().toISOString(),
  };
}

export function lookupTeamSeasonPpg(
  cache: TeamPpgCacheFile | undefined,
  teamId: string
): number | undefined {
  if (!cache) return undefined;
  return teamPpgFromRow(cache.teams[teamId]);
}

export function teamPpgMapFromCache(cache: TeamPpgCacheFile): Map<string, number> {
  const m = new Map<string, number>();
  for (const [teamId, row] of Object.entries(cache.teams)) {
    const ppg = teamPpgFromRow(row);
    if (ppg != null) m.set(teamId, ppg);
  }
  return m;
}

export const TEAM_PPG_CACHE_FILE = "team-ppg-cache.json";