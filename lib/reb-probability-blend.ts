import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { logsForModelRates, perMinuteRates } from "./baseline.js";
import { probMarketOver } from "./distributions.js";
import { effectiveNbDispersion } from "./observed-dispersion.js";
import { hitRateAtLineLast10 } from "./leg-history.js";

/** Blend distribution reb p with last-10 hit rate and minutes-adjusted per-minute rate. */
export function rebBlendedModelP(input: {
  distributionP: number;
  logs: PlayerGameLog[];
  line: number;
  projectedMinutes?: number;
}): number {
  const { distributionP, logs, line, projectedMinutes } = input;
  const modelLogs = logsForModelRates(logs);
  const l10 = hitRateAtLineLast10(logs, "reb", line);
  let rateP: number | null = null;
  const rates = perMinuteRates(modelLogs);
  const mins =
    projectedMinutes != null && projectedMinutes > 0
      ? projectedMinutes
      : modelLogs.length
        ? modelLogs.reduce((s, g) => s + g.minutes, 0) / modelLogs.length
        : 0;
  if (rates && mins > 0) {
    const mean = rates.reb * mins;
    const dispersion = effectiveNbDispersion("reb", modelLogs);
    rateP = probMarketOver("reb", mean, line, { dispersion });
  }

  let out = distributionP;
  if (l10 != null && rateP != null) {
    out = 0.3 * distributionP + 0.45 * l10 + 0.25 * rateP;
  } else if (l10 != null) {
    out = 0.4 * distributionP + 0.6 * l10;
  } else if (rateP != null) {
    out = 0.55 * distributionP + 0.45 * rateP;
  }
  return Math.min(0.95, Math.max(0.05, out));
}

function seasonPtsAvg(logs: PlayerGameLog[]): number | null {
  const modelLogs = logsForModelRates(logs);
  if (!modelLogs.length) return null;
  return modelLogs.reduce((s, g) => s + coalescePts(g.pts), 0) / modelLogs.length;
}

/** Usage band: low scorers stay tied to L10; stars tolerate wider model–form gap. */
export function ptsUsageBandParams(avgPts: number | null): {
  gapTriggerPp: number;
  maxAboveL10Pp: number;
} {
  const avg = avgPts ?? 14;
  if (avg < 8) return { gapTriggerPp: 0.05, maxAboveL10Pp: 0.08 };
  if (avg < 10) return { gapTriggerPp: 0.06, maxAboveL10Pp: 0.12 };
  if (avg < 14) return { gapTriggerPp: 0.1, maxAboveL10Pp: 0.18 };
  if (avg < 20) return { gapTriggerPp: 0.12, maxAboveL10Pp: 0.22 };
  return { gapTriggerPp: 0.14, maxAboveL10Pp: 0.25 };
}

/** Pull pts model toward last-10 when model runs hot vs recent form (band-aware). */
export function ptsFormCorrectedModelP(input: {
  distributionP: number;
  logs: PlayerGameLog[];
  line: number;
  gapTriggerPp?: number;
}): number {
  const l10 = hitRateAtLineLast10(input.logs, "pts", input.line);
  if (l10 == null) return input.distributionP;
  const band = ptsUsageBandParams(seasonPtsAvg(input.logs));
  const gap = input.gapTriggerPp ?? band.gapTriggerPp;
  const delta = input.distributionP - l10;
  if (delta > band.maxAboveL10Pp) {
    const cap = l10 + band.maxAboveL10Pp;
    const pull = Math.min(0.7, 0.45 + (delta - band.maxAboveL10Pp) * 1.5);
    const out = pull * cap + (1 - pull) * input.distributionP;
    return Math.min(0.95, Math.max(0.05, out));
  }
  if (delta < gap) return input.distributionP;
  const pull = Math.min(0.55, 0.35 + (delta - gap) * 1.2);
  const out = pull * l10 + (1 - pull) * input.distributionP;
  return Math.min(0.95, Math.max(0.05, out));
}