import type { PlayerGameLog } from "./types.js";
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
  const l10 = hitRateAtLineLast10(modelLogs, "reb", line);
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

/** Pull pts model toward last-10 when model runs hot vs recent form. */
export function ptsFormCorrectedModelP(input: {
  distributionP: number;
  logs: PlayerGameLog[];
  line: number;
  gapTriggerPp?: number;
}): number {
  const gap = input.gapTriggerPp ?? 0.12;
  const l10 = hitRateAtLineLast10(logsForModelRates(input.logs), "pts", input.line);
  if (l10 == null) return input.distributionP;
  const delta = input.distributionP - l10;
  if (delta < gap) return input.distributionP;
  const pull = Math.min(0.55, 0.35 + (delta - gap) * 1.2);
  const out = pull * l10 + (1 - pull) * input.distributionP;
  return Math.min(0.95, Math.max(0.05, out));
}