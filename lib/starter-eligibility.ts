import type { PlayerGameLog } from "./types.js";
import type { Market } from "./types.js";

const START_MINUTES = 20;
const MAIN_PLAY_MINUTES = 24;
const STARTS_IN_LAST_FIVE_MIN = 4;
const STARTS_IN_LAST_TEN_MIN = 3;
const ABSENCE_ROTATION_MIN_MPG = 15;

function recentFive(logs: PlayerGameLog[]): PlayerGameLog[] {
  return [...logs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
}

function recentTenPlayed(logs: PlayerGameLog[]): PlayerGameLog[] {
  return [...logs]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((g) => g.minutes >= 1)
    .slice(0, 10);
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

/** Absence angle: 15+ mpg in last 10 played, or 3+ starts in last 10. */
export function isRotationRelevantForAbsenceAngle(logs: PlayerGameLog[]): boolean {
  const recent = recentTenPlayed(logs);
  if (recent.length < 3) return false;
  if (startsInLastTen(logs) >= STARTS_IN_LAST_TEN_MIN) return true;
  const mpg = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
  return mpg >= ABSENCE_ROTATION_MIN_MPG;
}

/** When &lt;3 recent games, do not block absence tagging (PIT cache gaps). */
export function passesAbsenceRotationGate(logs: PlayerGameLog[]): boolean {
  if (recentTenPlayed(logs).length < 3) return true;
  return isRotationRelevantForAbsenceAngle(logs);
}

export function qualifiesStarter(
  logs: PlayerGameLog[],
  projectedMinutes: number
): boolean {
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