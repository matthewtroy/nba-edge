import type { PlayerGameLog } from "./types.js";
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

/**
 * Same ESPN-preference as model rates, but keeps minutes-only rows (e.g. suspect
 * pts) in with/without sample counts.
 */
export function logsForAbsenceSplits(logs: PlayerGameLog[]): PlayerGameLog[] {
  const season = logs.filter(absenceSplitPlayedLog);
  const espn = season.filter((g) => g.source !== "boxscore");
  if (espn.length >= 3) return espn;
  return season;
}

/**
 * Prefer this-season ESPN player logs. When that sample is under 3 (league
 * backfill stored the rest as boxscore), use those game logs so a priced
 * player is not dropped for an empty ESPN slice.
 */
export function logsForModelRates(logs: PlayerGameLog[]): PlayerGameLog[] {
  const season = logs.filter(seasonPlayedLog);
  const espn = season.filter((g) => g.source !== "boxscore");
  if (espn.length >= 3) return espn;
  return season;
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