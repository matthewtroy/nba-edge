import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import type { RostersFile } from "./rosters-file.js";
import {
  buildMinutesForecastsForPicks,
  mergeMissedAngleForecasts,
  minutesMaeBySituation,
} from "./minutes-forecast-slate.js";
import { runSpotChecks, type SpotCheckResult } from "./spot-check-run.js";
import type { MissedAnglesFile } from "./missed-angles.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";

export type MinutesValidatePlayerRow = {
  playerId: string;
  playerName: string;
  team: string;
  situation: string;
  forecast: number;
  actual: number | null;
  error: number | null;
};

export type MinutesValidateReport = {
  slateDate: string;
  writtenAt: string;
  pendingGames: string[];
  finalGameIds: string[];
  maeOverall: number;
  maeBySituation: Record<string, { n: number; mae: number }>;
  maeBeneficiaries: number;
  maeReturners: number;
  topMisses: MinutesValidatePlayerRow[];
  spotChecks: SpotCheckResult;
  spotSubjects: MinutesValidatePlayerRow[];
  playerCount: number;
  withActual: number;
};

function actualMinutesForSlate(
  slateDate: string,
  rosterIds: Set<string>,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  slateGameIds?: Set<string>
): Map<string, number> {
  const out = new Map<string, number>();
  for (const id of rosterIds) {
    const logs = logsByPlayer.get(id) ?? [];
    const log =
      (slateGameIds && logs.find((g) => slateGameIds.has(g.gameId))) ||
      logs.find((g) => g.date === slateDate || g.date.startsWith(slateDate));
    if (log && log.minutes >= 0) out.set(id, log.minutes);
  }
  return out;
}

export function buildMinutesValidateReport(input: {
  slateDate: string;
  picks: PickLeg[];
  slate: SlateGame[];
  injuries: InjuryEntry[];
  cache: GameLogCacheFile;
  rosters?: RostersFile | null;
  missedAngles?: MissedAnglesFile | null;
  finalGameIds?: Set<string>;
}): MinutesValidateReport {
  const logsFromCache = new Map<string, PlayerGameLog[]>();
  for (const [id, row] of Object.entries(input.cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const slateGameIds = new Set(input.slate.map((g) => g.id));
  const pitLogs = buildPitLogsMap(logsFromCache, input.slateDate, slateGameIds);
  const forecasts = buildMinutesForecastsForPicks(input.picks, input.injuries, pitLogs, {
    cache: input.cache,
    slate: input.slate,
    rosters: input.rosters,
  });
  mergeMissedAngleForecasts(
    forecasts,
    input.missedAngles,
    input.picks,
    input.injuries,
    pitLogs,
    { cache: input.cache, slate: input.slate, rosters: input.rosters }
  );

  const rosterIds = new Set<string>([...forecasts.keys(), ...input.picks.map((p) => p.playerId)]);
  // Actuals from full cache (post-tip); forecasts are PIT.
  const actualMinutes = actualMinutesForSlate(
    input.slateDate,
    rosterIds,
    logsFromCache,
    slateGameIds
  );

  const pendingGames = input.slate
    .filter((g) => input.finalGameIds && !input.finalGameIds.has(g.id))
    .map((g) => `${g.id} ${g.awayTeam}@${g.homeTeam}`);
  const finalGameIds = input.slate
    .filter((g) => !input.finalGameIds || input.finalGameIds.has(g.id))
    .map((g) => g.id);

  const finalIds =
    input.finalGameIds ??
    new Set(
      [...actualMinutes.entries()]
        .filter(([, m]) => m >= 0)
        .flatMap(([pid]) => {
          const pick = input.picks.find((p) => p.playerId === pid);
          return pick ? [pick.gameId] : [];
        })
    );
  // Prefer games with any box-score actual as final when caller omitted finalGameIds.
  const inferredFinal = new Set<string>();
  for (const p of input.picks) {
    if (actualMinutes.has(p.playerId)) inferredFinal.add(p.gameId);
  }
  const finals = input.finalGameIds?.size ? input.finalGameIds : inferredFinal;

  const rows: MinutesValidatePlayerRow[] = [];
  for (const [id, f] of forecasts) {
    const pick = input.picks.find((p) => p.playerId === id);
    if (pick && finals.size && !finals.has(pick.gameId)) continue;
    const actual = actualMinutes.get(id) ?? null;
    rows.push({
      playerId: id,
      playerName: pick?.playerName ?? f.playerName,
      team: pick?.team ?? "",
      situation: f.situation,
      forecast: f.forecastMinutes,
      actual,
      error: actual != null ? Math.abs(f.forecastMinutes - actual) : null,
    });
  }

  const withActual = rows.filter((r) => r.error != null);
  const maeOverall =
    withActual.length > 0
      ? withActual.reduce((s, r) => s + (r.error ?? 0), 0) / withActual.length
      : 0;
  const maeBySituation = minutesMaeBySituation(forecasts, actualMinutes);
  const benef = withActual.filter((r) => r.situation === "absence_beneficiary");
  const rets = withActual.filter((r) => r.situation === "return_ramp");
  const maeBeneficiaries =
    benef.length > 0 ? benef.reduce((s, r) => s + (r.error ?? 0), 0) / benef.length : 0;
  const maeReturners =
    rets.length > 0 ? rets.reduce((s, r) => s + (r.error ?? 0), 0) / rets.length : 0;

  const topMisses = [...withActual]
    .sort((a, b) => (b.error ?? 0) - (a.error ?? 0))
    .slice(0, 10);

  const spotChecks = runSpotChecks({
    slateDate: input.slateDate,
    picks: input.picks,
    slate: input.slate,
    injuries: input.injuries,
    cache: input.cache,
    rosters: input.rosters,
    missedAngles: input.missedAngles,
  });

  const spotIds = new Set(
    Object.values(spotChecks.checks)
      .map((c) => input.picks.find((p) => p.id === c.id)?.playerId)
      .filter(Boolean) as string[]
  );
  for (const key of Object.keys(spotChecks.checks)) {
    if (key === "nurkic_not_in_feed") {
      const nid = input.missedAngles?.entries?.find((e) => /Nurkic/i.test(e.playerName))?.playerId;
      if (nid) spotIds.add(nid);
    }
  }
  const spotSubjects = rows.filter((r) => spotIds.has(r.playerId) && r.actual != null);

  return {
    slateDate: input.slateDate,
    writtenAt: new Date().toISOString(),
    pendingGames,
    finalGameIds,
    maeOverall,
    maeBySituation,
    maeBeneficiaries,
    maeReturners,
    topMisses,
    spotChecks,
    spotSubjects,
    playerCount: rows.length,
    withActual: withActual.length,
  };
}