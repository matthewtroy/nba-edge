import type { PlayerGameLog } from "./types.js";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "./q1-game-log-data.js";
import { coalescePts } from "./types.js";
import { NBA_SEASON_OPENING_UTC } from "./pricing-config.js";
import { winsorizedModelLogs } from "./rate-window.js";

const WEIGHTS = { season: 0.5, last10: 0.3, last5: 0.2 };

function logSeasonDate(date: string | undefined): string {
  if (!date) return "";
  return date.slice(0, 10);
}

function seasonOnOrAfterOpen(g: PlayerGameLog): boolean {
  const d = logSeasonDate(g.date);
  return !(d && d < NBA_SEASON_OPENING_UTC);
}

function seasonPlayedLog(g: PlayerGameLog): boolean {
  if (!seasonOnOrAfterOpen(g)) return false;
  return g.minutes >= 1 && (g.pts ?? 0) + g.reb + g.ast + g.threes > 0;
}

/** Played minutes this season — for with/without game lists (no boxscore stat-total gate). */
function absenceSplitPlayedLog(g: PlayerGameLog): boolean {
  if (!seasonOnOrAfterOpen(g)) return false;
  return g.minutes >= 1;
}

function stampLegacyLogSourcesForMerge(logs: PlayerGameLog[]): PlayerGameLog[] {
  return logs.map((g) => {
    if (g.source === "boxscore") return g;
    if (g.source === "espn") return g;
    return { ...g, source: "espn" as const };
  });
}

function enrichEspnWithBoxscore(espn: PlayerGameLog, box: PlayerGameLog): PlayerGameLog {
  const next: PlayerGameLog = { ...espn, source: "espn" };
  if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
    if (next.q1Pts == null && box.q1Pts != null) next.q1Pts = box.q1Pts;
    if (next.q1Reb == null && box.q1Reb != null) next.q1Reb = box.q1Reb;
    if (next.q1Ast == null && box.q1Ast != null) next.q1Ast = box.q1Ast;
  }
  if (!next.opponentTeamId && box.opponentTeamId) next.opponentTeamId = box.opponentTeamId;
  if (next.fga == null && box.fga != null) next.fga = box.fga;
  if (next.fta == null && box.fta != null) next.fta = box.fta;
  if (next.fg3a == null && box.fg3a != null) next.fg3a = box.fg3a;
  if (box.started === true || box.started === false) next.started = box.started;
  return next;
}

/**
 * Per-game merge: dedupe by gameId, prefer ESPN row when both exist (enrich
 * ESPN with boxscore Q1 / opponent), never drop a game for source alone.
 */
export function mergePlayerGameLogsPreferEspn(logs: PlayerGameLog[]): PlayerGameLog[] {
  const stamped = stampLegacyLogSourcesForMerge(logs);
  const byId = new Map<string, PlayerGameLog[]>();
  const withoutId: PlayerGameLog[] = [];
  for (const g of stamped) {
    const id = g.gameId?.trim();
    if (!id) {
      withoutId.push(g);
      continue;
    }
    const group = byId.get(id) ?? [];
    group.push(g);
    byId.set(id, group);
  }
  const merged: PlayerGameLog[] = [];
  for (const group of byId.values()) {
    const espn = group.find((g) => g.source !== "boxscore");
    const box = group.find((g) => g.source === "boxscore");
    if (espn && box) merged.push(enrichEspnWithBoxscore(espn, box));
    else merged.push(espn ?? box ?? group[0]!);
  }
  return [...merged, ...withoutId].sort((a, b) => b.date.localeCompare(a.date));
}

/** Keeps minutes-only rows (e.g. suspect pts) in with/without sample counts. */
export function logsForAbsenceSplits(logs: PlayerGameLog[]): PlayerGameLog[] {
  const season = logs.filter(absenceSplitPlayedLog);
  return mergePlayerGameLogsPreferEspn(season);
}

/** Season played games with per-game ESPN preference (no wholesale source drop). */
export function logsForModelRates(logs: PlayerGameLog[]): PlayerGameLog[] {
  const season = logs.filter(seasonPlayedLog);
  return mergePlayerGameLogsPreferEspn(season);
}

export interface PerMinuteRates {
  pts: number;
  reb: number;
  ast: number;
  threes: number;
}

export function perMinuteRates(logs: PlayerGameLog[]): PerMinuteRates | null {
  const played = winsorizedModelLogs(logs);
  if (played.length < 3) return null;

  const avgMin =
    played.reduce((s, g) => s + g.minutes, 0) / played.length;
  if (avgMin < 12) return null;

  const blend = (getter: (g: PlayerGameLog) => number) => {
    const last5 = played.slice(0, 5);
    const last10 = played.slice(0, 10);
    const season = played;
    const rate = (arr: PlayerGameLog[]) => {
      let mins = 0;
      let statSum = 0;
      for (const g of arr) {
        const v = getter(g);
        if (v == null || !Number.isFinite(v)) continue;
        mins += g.minutes;
        statSum += v;
      }
      if (mins === 0) return 0;
      return statSum / mins;
    };
    return (
      WEIGHTS.season * rate(season) +
      WEIGHTS.last10 * rate(last10) +
      WEIGHTS.last5 * rate(last5)
    );
  };

  return {
    pts: blend((g): number => {
      if (g.suspectStats?.includes("pts") || g.pts == null) return 0;
      return g.pts;
    }),
    reb: blend((g) => g.reb),
    ast: blend((g) => g.ast),
    threes: blend((g) => g.threes),
  };
}

export function projectedMinutes(logs: PlayerGameLog[]): number {
  const played = winsorizedModelLogs(logs);
  if (played.length === 0) return 0;
  const last5 = played.slice(0, 5).map((g) => g.minutes);
  last5.sort((a, b) => a - b);
  const mid = Math.floor(last5.length / 2);
  const median =
    last5.length % 2 === 0
      ? (last5[mid - 1] + last5[mid]) / 2
      : last5[mid];
  const seasonAvg =
    played.reduce((s, g) => s + g.minutes, 0) / played.length;
  return median * 0.7 + seasonAvg * 0.3;
}

export interface ProjectedStats {
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  minutes: number;
}

export function projectBaseline(
  rates: PerMinuteRates,
  minutes: number
): ProjectedStats {
  return {
    pts: rates.pts * minutes,
    reb: rates.reb * minutes,
    ast: rates.ast * minutes,
    threes: rates.threes * minutes,
    minutes,
  };
}

function logsWithQ1Stat(logs: PlayerGameLog[], stat: "pts" | "reb" | "ast"): PlayerGameLog[] {
  const suspect: Record<typeof stat, "q1pts" | "q1reb" | "q1ast"> = {
    pts: "q1pts",
    reb: "q1reb",
    ast: "q1ast",
  };
  const suspectStat = suspect[stat];
  return logs.filter((g) => {
    if (g.minutes < 1 || (g.pts ?? 0) <= 0) return false;
    if (g.suspectStats?.includes(suspectStat)) return false;
    if (stat === "pts") return g.q1Pts != null;
    if (stat === "reb") return g.q1Reb != null;
    return g.q1Ast != null;
  });
}

export function q1Share(logs: PlayerGameLog[], stat: "pts" | "reb" | "ast"): number {
  const withQ1 = logsWithQ1Stat(logs, stat);
  if (withQ1.length < 3) return 0.26;
  let q1 = 0;
  let full = 0;
  for (const g of withQ1.slice(0, 10)) {
    if (stat === "pts") {
      q1 += g.q1Pts ?? 0;
      full += coalescePts(g.pts);
    } else if (stat === "reb") {
      q1 += g.q1Reb ?? 0;
      full += g.reb;
    } else {
      q1 += g.q1Ast ?? 0;
      full += g.ast;
    }
  }
  if (full <= 0) return 0.26;
  return q1 / full;
}