import type { PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { SAMPLE_SHRINK_K } from "./sample-probability.js";

export const RAMP_TAG = "R1-ramp";

export type ReturnRamp = {
  gamesBack: number;
  returnMinutes: number[];
  preInjuryAverage: number;
  recentAverage: number;
  steppedMinutes: number;
  shrunkMinutes: number;
  tag: typeof RAMP_TAG;
  reasonLine: string;
};

function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

function played(logs: PlayerGameLog[]): PlayerGameLog[] {
  return logsForModelRates(logs).filter((g) => g.minutes >= 1);
}

/**
 * First 2–5 games back from a 5+ game absence, with those minutes still
 * under the pre-injury average. The next game steps toward that average
 * and the step is shrunk by n/(n+5) toward the return-game mean.
 */
export function returnFromInjuryRamp(
  logs: PlayerGameLog[],
  teamGames?: { gameId: string; date: string }[]
): ReturnRamp | null {
  const rows = played(logs);
  if (rows.length < 5) return null;
  const byId = new Map(logs.map((g) => [g.gameId, g]));
  const schedule =
    teamGames && teamGames.length
      ? [...teamGames].sort((a, b) => b.date.localeCompare(a.date))
      : null;

  let returnNewestFirst: PlayerGameLog[] = [];
  let missed = 0;

  if (schedule) {
    let inGap = false;
    for (const tg of schedule) {
      const row = byId.get(tg.gameId);
      const didPlay = !!row && row.minutes >= 1;
      if (!inGap) {
        if (didPlay && row) {
          returnNewestFirst.push(row);
          if (returnNewestFirst.length > 5) return null;
          continue;
        }
        if (!returnNewestFirst.length) return null;
        inGap = true;
        missed = 1;
        continue;
      }
      if (!didPlay) {
        missed += 1;
        continue;
      }
      break;
    }
  } else {
    const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date));
    returnNewestFirst = [sorted[0]!];
    let foundGap = false;
    for (let i = 1; i < sorted.length; i++) {
      const newer = Date.parse(sorted[i - 1]!.date.slice(0, 10));
      const older = Date.parse(sorted[i]!.date.slice(0, 10));
      const days =
        Number.isFinite(newer) && Number.isFinite(older)
          ? Math.round((newer - older) / 86_400_000)
          : 0;
      if (days >= 12) {
        foundGap = true;
        missed = 5;
        break;
      }
      returnNewestFirst.push(sorted[i]!);
      if (returnNewestFirst.length > 5) return null;
    }
    if (!foundGap) return null;
  }

  if (missed < 5) return null;
  if (returnNewestFirst.length < 2 || returnNewestFirst.length > 5) return null;
  const returnGames = [...returnNewestFirst].reverse();
  const firstBack = returnGames[0]!.date;
  const pre = rows
    .filter((g) => g.date < firstBack)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);
  if (pre.length < 3) return null;
  const preAvg = mean(pre.map((g) => g.minutes));
  const returnMins = returnGames.map((g) => g.minutes);
  if (!returnMins.every((m) => m + 0.5 < preAvg)) return null;

  const gamesBack = returnGames.length;
  const last = returnMins[returnMins.length - 1]!;
  const recentAvg = mean(returnMins);
  const remaining = Math.max(1, 6 - gamesBack);
  const stepped = Math.min(preAvg - 0.1, last + (preAvg - last) / remaining);
  const weight = gamesBack / (gamesBack + SAMPLE_SHRINK_K);
  const shrunk = weight * stepped + (1 - weight) * recentAvg;
  if (!(shrunk > recentAvg) || !(shrunk < preAvg)) return null;

  const shown = returnMins.map((m) => Math.round(m));
  const preShown = Math.round(preAvg);
  return {
    gamesBack,
    returnMinutes: shown,
    preInjuryAverage: preShown,
    recentAverage: recentAvg,
    steppedMinutes: stepped,
    shrunkMinutes: shrunk,
    tag: RAMP_TAG,
    reasonLine: `Minutes ramp: game ${gamesBack} back (${shown.join(" → ")} min, pre-injury ${preShown})`,
  };
}
