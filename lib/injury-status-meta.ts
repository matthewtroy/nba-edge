import type { InjuryEntry, PlayerGameLog } from "./types.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";
import { injuryStatusScopeKey } from "./injury-status-scope.js";
import {
  playerAbsentInGame,
  teamGamesChronological,
} from "./teammate-log-absence.js";

export function injurySourceTimestampIso(
  entry: Pick<InjuryEntry, "reportTime" | "updatedAt">,
  fallbackIso: string
): string {
  const ms = injuryEntryRecencyMs(entry as InjuryEntry);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : fallbackIso;
}

export function missedGamesStreakStartIso(
  playerLogs: PlayerGameLog[] | undefined,
  teamGames: { gameId: string; date: string }[]
): string | null {
  if (!playerLogs?.length || !teamGames.length) return null;
  const sorted = [...teamGames].sort((a, b) => b.date.localeCompare(a.date));
  let streakStartDate: string | null = null;
  for (const tg of sorted) {
    if (playerAbsentInGame(playerLogs, tg.gameId)) {
      streakStartDate = tg.date;
    } else {
      break;
    }
  }
  if (!streakStartDate) return null;
  const ms = Date.parse(streakStartDate);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function playerPlayedLastTeamGame(
  playerLogs: PlayerGameLog[] | undefined,
  teamGames: { gameId: string; date: string }[]
): boolean {
  const last = teamGames[0];
  if (!last || !playerLogs?.length) return false;
  const row = playerLogs.find((g) => g.gameId === last.gameId);
  return Boolean(row && row.minutes >= 1);
}

/** Source order: feed timestamp → first observed → missed-game streak start. */
export function resolveStatusChangedAt(
  entry: InjuryEntry,
  prev: InjuryEntry | undefined,
  opts: {
    sweepIso: string;
    firstObservedAt: string;
    playerLogs?: PlayerGameLog[];
    teamGames?: { gameId: string; date: string }[];
  }
): string {
  if (prev && prev.status === entry.status && prev.statusChangedAt) {
    return prev.statusChangedAt;
  }

  const source = injurySourceTimestampIso(entry, opts.sweepIso);
  const missed = missedGamesStreakStartIso(opts.playerLogs, opts.teamGames ?? []);
  const ordered = [source, opts.firstObservedAt, missed ?? ""].filter(
    (iso): iso is string => Boolean(iso) && Number.isFinite(Date.parse(iso))
  );
  return ordered[0] ?? opts.sweepIso;
}

export interface InjuryStatusMetaContext {
  sweepIso: string;
  playerLogsById: Map<string, PlayerGameLog[]>;
  teamGamesByTeamId: Map<string, { gameId: string; date: string }[]>;
}

export function buildInjuryStatusMetaContext(
  gameLogCache: Record<string, { logs: PlayerGameLog[] }>,
  teamPlayerIdsByTeam: Map<string, string[]>
): InjuryStatusMetaContext {
  const playerLogsById = new Map<string, PlayerGameLog[]>();
  for (const [id, row] of Object.entries(gameLogCache)) {
    if (row?.logs?.length) playerLogsById.set(id, row.logs);
  }
  const teamGamesByTeamId = new Map<string, { gameId: string; date: string }[]>();
  const gameLogsByPlayer = playerLogsById;
  for (const [teamId, playerIds] of teamPlayerIdsByTeam) {
    teamGamesByTeamId.set(teamId, teamGamesChronological(gameLogsByPlayer, playerIds));
  }
  return {
    sweepIso: new Date().toISOString(),
    playerLogsById,
    teamGamesByTeamId,
  };
}

export function applyInjuryStatusMeta(
  previous: InjuryEntry[],
  incoming: InjuryEntry[],
  ctx: InjuryStatusMetaContext
): InjuryEntry[] {
  const prevMap = new Map(previous.map((e) => [injuryStatusScopeKey(e), e]));
  return incoming.map((entry) => {
    const prev = prevMap.get(injuryStatusScopeKey(entry));
    const firstObservedAt =
      prev?.firstObservedAt ?? injurySourceTimestampIso(entry, ctx.sweepIso);
    const teamGames = ctx.teamGamesByTeamId.get(entry.teamId) ?? [];
    const logs = ctx.playerLogsById.get(entry.playerId);
    const statusChangedAt = resolveStatusChangedAt(entry, prev, {
      sweepIso: ctx.sweepIso,
      firstObservedAt,
      playerLogs: logs,
      teamGames,
    });
    return { ...entry, firstObservedAt, statusChangedAt };
  });
}

/** Backfill status fields on disk without refreshing timestamps when status unchanged. */
export function backfillInjuryStatusFields(
  entries: InjuryEntry[],
  ctx: InjuryStatusMetaContext
): InjuryEntry[] {
  return applyInjuryStatusMeta(entries, entries, {
    ...ctx,
    sweepIso: ctx.sweepIso,
  });
}