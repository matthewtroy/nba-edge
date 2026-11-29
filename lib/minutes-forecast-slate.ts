import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import {
  buildTeamMinutesForecast,
  type PlayerMinutesForecast,
} from "./minutes-forecast.js";

export function buildMinutesForecastsForPicks(
  picks: PickLeg[],
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>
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
    const playerIds = [...new Set(legs.map((l) => l.playerId))];
    const players = playerIds.map((id) => {
      const leg = legs.find((l) => l.playerId === id)!;
      return {
        id,
        name: leg.playerName,
        position: (leg as PickLeg & { position?: string }).position ?? "",
        gameLogs: logsByPlayer.get(id) ?? [],
      };
    });
    const teamInj = injuries.filter(
      (i) => i.teamName === team && (!i.gameId || i.gameId === gameId)
    );
    const fc = buildTeamMinutesForecast({
      teamId: team,
      gameId,
      players,
      injuries: teamInj,
      gameLogsByPlayer: logsByPlayer,
    });
    for (const [id, row] of fc) out.set(id, row);
  }
  return out;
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