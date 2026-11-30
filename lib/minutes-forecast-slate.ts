import type { GameLogCacheFile } from "./game-log-cache.js";
import type { RostersFile } from "./rosters-file.js";
import { teamIdFromSlate, playerMetaFromRosters } from "./rosters-lookup.js";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import {
  buildTeamMinutesForecast,
  type PlayerMinutesForecast,
} from "./minutes-forecast.js";
import type { MissedAnglesFile } from "./missed-angles.js";

export function teamIdForSide(
  teamName: string,
  gameId: string,
  slate: SlateGame[]
): string | undefined {
  const game = slate.find((g) => g.id === gameId);
  if (!game) return undefined;
  if (game.homeTeam === teamName) return game.homeTeamId;
  if (game.awayTeam === teamName) return game.awayTeamId;
  return undefined;
}

export function rosterPlayerIdsForTeamGame(input: {
  team: string;
  gameId: string;
  picks: PickLeg[];
  injuries: InjuryEntry[];
  cache?: GameLogCacheFile;
  slate?: SlateGame[];
  rosters?: RostersFile | null;
}): Set<string> {
  const ids = new Set<string>();
  for (const p of input.picks) {
    if (p.team === input.team && p.gameId === input.gameId) ids.add(p.playerId);
  }
  for (const inj of input.injuries) {
    if (inj.teamName !== input.team) continue;
    if (inj.gameId && inj.gameId !== input.gameId) continue;
    ids.add(inj.playerId);
  }
  const teamId = input.slate ? teamIdFromSlate(input.team, input.gameId, input.slate) : undefined;
  if (input.rosters && teamId) {
    for (const p of input.rosters.players) {
      if (p.teamId === teamId) ids.add(p.playerId);
    }
  } else if (input.cache && teamId) {
    for (const [id, row] of Object.entries(input.cache)) {
      if (row.teamId === teamId) ids.add(id);
    }
  }
  return ids;
}

function resolveNamePosition(
  playerId: string,
  picks: PickLeg[],
  injuries: InjuryEntry[],
  cache?: GameLogCacheFile,
  rosters?: RostersFile | null,
  teamId?: string
): { name: string; position: string } {
  const fromRoster = playerMetaFromRosters(rosters, playerId, teamId);
  const leg = picks.find((p) => p.playerId === playerId);
  const inj = injuries.find((i) => i.playerId === playerId);
  const c = cache?.[playerId];
  const legPos = (leg as (PickLeg & { position?: string }) | undefined)?.position;
  return {
    name: leg?.playerName ?? inj?.playerName ?? fromRoster?.name ?? c?.playerName ?? playerId,
    position: fromRoster?.position ?? c?.position ?? legPos ?? "G",
  };
}

export function buildMinutesForecastsForPicks(
  picks: PickLeg[],
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  opts?: { cache?: GameLogCacheFile; slate?: SlateGame[]; rosters?: RostersFile | null }
): Map<string, PlayerMinutesForecast> {
  const out = new Map<string, PlayerMinutesForecast>();
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    const key = `${p.team}|${p.gameId}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  for (const [key, legs] of groups) {
    const [team, gameId] = key.split("|") as [string, string];
    const teamId = opts?.slate ? teamIdFromSlate(team, gameId, opts.slate) : undefined;
    const rosterIds = rosterPlayerIdsForTeamGame({
      team,
      gameId,
      picks,
      injuries,
      cache: opts?.cache,
      slate: opts?.slate,
      rosters: opts?.rosters,
    });
    const players = [...rosterIds].map((id) => {
      const meta = resolveNamePosition(id, picks, injuries, opts?.cache, opts?.rosters, teamId);
      return {
        id,
        name: meta.name,
        position: meta.position,
        gameLogs: logsByPlayer.get(id) ?? opts?.cache?.[id]?.logs ?? [],
      };
    });
    const teamInj = injuries.filter(
      (i) => i.teamName === team && rosterIds.has(i.playerId)
    );
    const fc = buildTeamMinutesForecast({
      teamId: teamId ?? team,
      gameId,
      players: players.filter((p) => rosterIds.has(p.id)),
      injuries: teamInj,
      gameLogsByPlayer: logsByPlayer,
      rosterIds,
    });
    for (const [id, row] of fc) out.set(id, row);
  }
  return out;
}

/** Add team forecasts for missed-angle players not on the picks feed. */
export function mergeMissedAngleForecasts(
  out: Map<string, PlayerMinutesForecast>,
  missed: MissedAnglesFile | null | undefined,
  picks: PickLeg[],
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  opts?: { cache?: GameLogCacheFile; slate?: SlateGame[]; rosters?: RostersFile | null }
): void {
  for (const entry of missed?.entries ?? []) {
    if (out.has(entry.playerId)) continue;
    const gameId = entry.gameId;
    const game = opts?.slate?.find((g) => g.id === gameId);
    const leg = picks.find((p) => p.gameId === entry.gameId);
    let teamName =
      leg?.team ??
      picks.find((p) => p.gameId === entry.gameId)?.team;
    if (!teamName && game && opts?.rosters) {
      const onSide = (teamId: string, name: string) => {
        if (
          opts.rosters!.players.some(
            (p) =>
              p.playerId === entry.playerId &&
              String(p.teamId) === String(teamId)
          )
        ) {
          teamName = name;
        }
      };
      onSide(game.homeTeamId, game.homeTeam);
      onSide(game.awayTeamId, game.awayTeam);
    }
    if (!teamName) continue;
    const teamId = opts?.slate ? teamIdFromSlate(teamName, gameId, opts.slate) : undefined;
    const rosterIds = rosterPlayerIdsForTeamGame({
      team: teamName,
      gameId,
      picks,
      injuries,
      cache: opts?.cache,
      slate: opts?.slate,
      rosters: opts?.rosters,
    });
    rosterIds.add(entry.playerId);
    const players = [...rosterIds].map((id) => {
      const meta = resolveNamePosition(id, picks, injuries, opts?.cache, opts?.rosters, teamId);
      return {
        id,
        name: meta.name,
        position: meta.position,
        gameLogs: logsByPlayer.get(id) ?? opts?.cache?.[id]?.logs ?? [],
      };
    });
    const teamInj = injuries.filter(
      (i) => rosterIds.has(i.playerId) && (!i.gameId || i.gameId === gameId)
    );
    const fc = buildTeamMinutesForecast({
      teamId: teamId ?? teamName,
      gameId,
      players: players.filter((p) => rosterIds.has(p.id)),
      injuries: teamInj,
      gameLogsByPlayer: logsByPlayer,
      rosterIds,
      includePlayerIds: new Set([entry.playerId]),
    });
    const row = fc.get(entry.playerId);
    if (row) out.set(entry.playerId, row);
  }
}

export function minutesMaeBySituation(
  forecasts: Map<string, PlayerMinutesForecast>,
  actualMinutes: Map<string, number>
): Record<string, { n: number; mae: number }> {
  const acc: Record<string, { n: number; sum: number }> = {
    normal: { n: 0, sum: 0 },
    absence_beneficiary: { n: 0, sum: 0 },
    return_ramp: { n: 0, sum: 0 },
  };
  for (const [id, f] of forecasts) {
    const actual = actualMinutes.get(id);
    if (actual == null) continue;
    const sit = f.situation;
    acc[sit]!.n += 1;
    acc[sit]!.sum += Math.abs(f.forecastMinutes - actual);
  }
  const out: Record<string, { n: number; mae: number }> = {};
  for (const [k, v] of Object.entries(acc)) {
    out[k] = { n: v.n, mae: v.n ? v.sum / v.n : 0 };
  }
  return out;
}