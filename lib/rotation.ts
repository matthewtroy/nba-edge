import type { PlayerGameLog } from "./types.js";
import { logsForModelRates, projectedMinutes } from "./baseline.js";

export const ROTATION_MIN_MPG = 8;

export function gamesPlayedInLast10(logs: PlayerGameLog[]): number {
  return logs.filter((g) => g.minutes >= 1).slice(0, 10).length;
}

export function avgMinutesRecent(logs: PlayerGameLog[], window = 10): number {
  const recent = logs.filter((g) => g.minutes >= 1).slice(0, window);
  if (!recent.length) return 0;
  return recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
}

/** Current rotation window: ≥8 mpg; fringe / two-way excluded unless ≥3 recent games at ≥8 mpg. */
export function isCurrentRotation(logs: PlayerGameLog[]): boolean {
  const recent = logs.filter((g) => g.minutes >= 1).slice(0, 10);
  if (recent.length < 3) return false;
  if (avgMinutesRecent(logs) < ROTATION_MIN_MPG) return false;
  const core = logsForModelRates(logs);
  const baseline = projectedMinutes(core.length ? core : logs);
  return baseline >= ROTATION_MIN_MPG;
}

/** Rotation player: same as current rotation (≥8 mpg window). */
export function isMeaningfulRotation(logs: PlayerGameLog[]): boolean {
  return isCurrentRotation(logs);
}