import type { InjuryEntry, PlayerGameLog } from "./types.js";
import type { Market } from "./types.js";
import { logsForModelRates, projectedMinutes } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";

const START_MINUTES = 20;
const MAIN_PLAY_MINUTES = 24;
const STARTS_IN_LAST_FIVE_MIN = 4;
const STARTS_IN_LAST_TEN_MIN = 3;
const ABSENCE_ROTATION_MIN_MPG = 15;
/** Season games on this team must average this many minutes, or the player started 5+. */
const ABSENCE_SEASON_MIN_MPG = 20;
const ABSENCE_SEASON_STARTS = 5;
/** Meaningful usage: top 7 on the team by minutes per game. */
const ABSENCE_TOP_BY_MINUTES = 7;
/** Pre-publish rotation-gap: top N by season usage volume on the team. */
const ANGLE_GAP_TOP_USAGE_RANK = 3;
/** Games inside this window before the team's latest game are "recent". */
const RECENT_WINDOW_MS = 21 * 24 * 60 * 60 * 1000;

export type AbsenceRotationContext = {
  /** Season minutes count only for this team. */
  teamId?: string;
  /** Other players on the team, for the top-7 minutes cut and the recent window. */
  teammateLogs?: PlayerGameLog[][];
};

export type StarterLineupHint = {
  /** Player is in the projected or confirmed starting five. */
  inLineup: boolean;
  /** Minutes proxy is the last resort, when no boxscore or confirmed lineup exists. */
  source: "boxscore" | "confirmed" | "minutes-proxy";
};

function recentFive(logs: PlayerGameLog[]): PlayerGameLog[] {
  return [...logs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
}

function recentTenPlayed(logs: PlayerGameLog[]): PlayerGameLog[] {
  return [...logs]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((g) => g.minutes >= 1)
    .slice(0, 10);
}

function dayMs(date: string): number {
  const ms = Date.parse(date.slice(0, 10));
  return Number.isFinite(ms) ? ms : 0;
}

/** Latest date on this player or their teammates — the team's most recent game. */
export function rotationAsOfDate(logs: PlayerGameLog[], ctx?: AbsenceRotationContext): string | undefined {
  let best = "";
  const consider = (rows: PlayerGameLog[]) => {
    for (const g of rows) {
      if (g.date && g.date > best) best = g.date;
    }
  };
  consider(logs);
  for (const mate of ctx?.teammateLogs ?? []) consider(mate);
  return best || undefined;
}

/** Season games for this team (model-rate logs). */
export function seasonLogsForTeam(logs: PlayerGameLog[], teamId?: string): PlayerGameLog[] {
  const played = logsForModelRates(logs).filter((g) => g.minutes >= 1);
  if (!teamId) return played;
  return played.filter((g) => !g.teamId || g.teamId === teamId);
}

/** Played games in the 21 days before the team's latest game. */
export function recentWindowPlayed(logs: PlayerGameLog[], ctx?: AbsenceRotationContext): PlayerGameLog[] {
  const season = seasonLogsForTeam(logs, ctx?.teamId);
  const asOf = rotationAsOfDate(season.length ? season : logs, ctx);
  if (!asOf) return season.slice(0, 10);
  const cutoff = dayMs(asOf) - RECENT_WINDOW_MS;
  return season.filter((g) => dayMs(g.date) >= cutoff);
}

function averageMinutes(logs: PlayerGameLog[]): number {
  if (!logs.length) return 0;
  return logs.reduce((s, g) => s + g.minutes, 0) / logs.length;
}

function seasonStartCount(logs: PlayerGameLog[]): number {
  const anyFlag = logs.some((g) => g.started === true || g.started === false);
  if (!anyFlag) return logs.filter((g) => g.minutes >= START_MINUTES).length;
  return logs.filter((g) => g.started === true).length;
}

/** True when this player is inside the team's top 7 by season minutes per game. */
export function isTopMinutesOnTeam(logs: PlayerGameLog[], ctx?: AbsenceRotationContext): boolean {
  const mates = ctx?.teammateLogs;
  if (!mates) return true;
  const selfAvg = averageMinutes(seasonLogsForTeam(logs, ctx?.teamId));
  let ahead = 0;
  for (const mate of mates) {
    const avg = averageMinutes(seasonLogsForTeam(mate, ctx?.teamId));
    if (avg > selfAvg) ahead += 1;
  }
  return ahead < ABSENCE_TOP_BY_MINUTES;
}

/**
 * Season usage volume (FGA + 0.44 FTA, or points when shot attempts are missing).
 * Share of the team total is the ranking weight for an absence.
 */
export function seasonUsageVolume(logs: PlayerGameLog[], teamId?: string): number {
  const season = seasonLogsForTeam(logs, teamId);
  let volume = 0;
  for (const g of season) {
    const attempts = (g.fga ?? 0) + 0.44 * (g.fta ?? 0);
    volume += attempts > 0 ? attempts : (g.pts ?? 0) * 0.45;
  }
  return volume;
}

export function seasonUsageShare(logs: PlayerGameLog[], ctx?: AbsenceRotationContext): number {
  const self = seasonUsageVolume(logs, ctx?.teamId);
  let total = self;
  for (const mate of ctx?.teammateLogs ?? []) total += seasonUsageVolume(mate, ctx?.teamId);
  return total > 0 ? self / total : 0;
}

/** ESPN boxscore starts in the player's last five games (minutes proxy when `started` missing). */
export function startsInLastFive(logs: PlayerGameLog[]): number {
  return recentFive(logs).filter((g) =>
    g.started === true ? true : g.started === false ? false : g.minutes >= START_MINUTES
  ).length;
}

/** Starts in last ten games with minutes (proxy when `started` missing). */
export function startsInLastTen(logs: PlayerGameLog[]): number {
  return recentTenPlayed(logs).filter((g) =>
    g.started === true ? true : g.started === false ? false : g.minutes >= START_MINUTES
  ).length;
}

/** True when this player's season usage volume ranks in the team's top three. */
export function isTop3UsageOnTeam(logs: PlayerGameLog[], ctx?: AbsenceRotationContext): boolean {
  const mates = ctx?.teammateLogs;
  const self = seasonUsageVolume(logs, ctx?.teamId);
  if (self <= 0) return false;
  if (!mates?.length) return true;
  let ahead = 0;
  for (const mate of mates) {
    if (seasonUsageVolume(mate, ctx?.teamId) > self + 1e-9) ahead += 1;
  }
  return ahead < ANGLE_GAP_TOP_USAGE_RANK;
}

export type RotationOutGapReason = "projected_minutes" | "top3_usage";

/** Rotation out for angle_gap audit: 15+ projected minutes or top-3 team usage. */
export function rotationOutReasonsForAngleGap(
  inj: InjuryEntry,
  logs: PlayerGameLog[],
  ctx?: AbsenceRotationContext
): RotationOutGapReason[] {
  if (!isOutOrDoubtful(inj.status)) return [];
  const reasons: RotationOutGapReason[] = [];
  const rateLogs = logsForModelRates(logs);
  if (projectedMinutes(rateLogs) + 1e-9 >= ABSENCE_ROTATION_MIN_MPG) {
    reasons.push("projected_minutes");
  }
  if (rateLogs.length > 0 && isTop3UsageOnTeam(logs, ctx)) {
    reasons.push("top3_usage");
  }
  return reasons;
}

export function isRotationOutForAngleGap(
  inj: InjuryEntry,
  logs: PlayerGameLog[],
  ctx?: AbsenceRotationContext
): boolean {
  return rotationOutReasonsForAngleGap(inj, logs, ctx).length > 0;
}

/** Absence angle: 15+ mpg in last 10 played, or 3+ starts in last 10. */
export function isRotationRelevantForAbsenceAngle(logs: PlayerGameLog[]): boolean {
  const recent = recentTenPlayed(logs);
  if (recent.length < 3) return false;
  if (startsInLastTen(logs) >= STARTS_IN_LAST_TEN_MIN) return true;
  const mpg = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
  return mpg >= ABSENCE_ROTATION_MIN_MPG;
}

/**
 * An absent player counts only with a real rotation resume on this team:
 * season games average 20+ minutes or they started 5+, and they are top 7 by minutes.
 * A thin recent sample (1–2 games in the last 21 days) never passes.
 * A season-long absentee (no games in that window) still counts when the season test passes.
 */
export function passesAbsenceRotationGate(
  logs: PlayerGameLog[],
  ctx?: AbsenceRotationContext
): boolean {
  const season = seasonLogsForTeam(logs, ctx?.teamId);
  const recent = recentWindowPlayed(logs, ctx);
  const avg = averageMinutes(season);
  const starts = seasonStartCount(season);
  const seasonTest = season.length > 0 && (avg >= ABSENCE_SEASON_MIN_MPG || starts >= ABSENCE_SEASON_STARTS);
  const top = isTopMinutesOnTeam(logs, ctx);
  const minSeasonGames =
    seasonTest && avg + 1e-9 >= ABSENCE_SEASON_MIN_MPG ? 2 : 3;
  if (recent.length > 0 && recent.length < 3) {
    if (
      seasonTest &&
      top &&
      season.length >= 5 &&
      avg + 1e-9 >= ABSENCE_SEASON_MIN_MPG
    ) {
      return true;
    }
    return false;
  }
  if (recent.length === 0) {
    if (season.length >= 1 && season.length < minSeasonGames && seasonTest && top) {
      return avg + 1e-9 >= ABSENCE_ROTATION_MIN_MPG;
    }
    return season.length >= minSeasonGames && seasonTest && top;
  }
  return seasonTest && top;
}

/** Rotation gate or an official Out listing with no cache logs yet (roster id required). */
export function passesAbsenceRotationGateForInjury(
  inj: InjuryEntry,
  logs: PlayerGameLog[],
  ctx?: AbsenceRotationContext
): boolean {
  if (passesAbsenceRotationGate(logs, ctx)) return true;
  if (!isOutOrDoubtful(inj.status)) return false;
  if (logsForModelRates(logs).length > 0) return false;
  if (!/official|nba/i.test(inj.source ?? "")) return false;
  return Boolean(inj.playerId?.trim() && resolveTeamNameForInjuryOnCtx(inj, ctx));
}

function resolveTeamNameForInjuryOnCtx(
  inj: InjuryEntry,
  ctx?: AbsenceRotationContext
): boolean {
  if (inj.teamName?.trim()) return true;
  return Boolean(ctx?.teamId && inj.teamId === ctx.teamId);
}

/**
 * Boxscore / confirmed lineup wins. A starter on a minutes cap is still a starter.
 * Minutes proxy (24+ projected and 4/5 starts) only when no lineup exists.
 */
export function qualifiesStarter(
  logs: PlayerGameLog[],
  projectedMinutes: number,
  hint?: StarterLineupHint
): boolean {
  if (hint && hint.source !== "minutes-proxy") return hint.inLineup;
  return projectedMinutes >= MAIN_PLAY_MINUTES && startsInLastFive(logs) >= STARTS_IN_LAST_FIVE_MIN;
}

/** Main stat rungs for Main Play — no micro 3+ reb/ast */
export function isMainPlayStatLine(market: Market, line: number): boolean {
  if (market === "pts") return line >= 10;
  if (market === "reb") return line >= 5;
  if (market === "ast") return line >= 5;
  if (market === "3pm") return line >= 1;
  return false;
}
