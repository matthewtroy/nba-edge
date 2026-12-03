import type { PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { isHubPasser } from "./role-adjusted-projection.js";
import { probMarketOver } from "./distributions.js";
import { effectiveNbDispersion, effectivePointsSd } from "./observed-dispersion.js";

/** Offered probabilities never sit above this. Rungs are capped, not dropped. */
export const PROBABILITY_CAP = 0.92;
/** Shrink a small sample toward the role prior. Weight on the sample is n/(n+5). */
export const SAMPLE_SHRINK_K = 5;

export function sampleShrinkWeight(n: number): number {
  if (n <= 0) return 0;
  return n / (n + SAMPLE_SHRINK_K);
}

/** sampleP * n/(n+5) + priorP * 5/(n+5), then cap at 92%. */
export function shrinkSampleProbability(sampleP: number, priorP: number, n: number): number {
  const w = sampleShrinkWeight(n);
  const shrunk = w * sampleP + (1 - w) * priorP;
  return Math.min(PROBABILITY_CAP, Math.max(0.001, shrunk));
}

/**
 * League scoring baseline for the role. A playmaking big keeps a 7-assist
 * prior; a generic center does not.
 */
export function roleBaselineMean(market: string, position: string | undefined, hubPasser: boolean): number {
  const pos = (position ?? "").toUpperCase();
  const big = pos.includes("C") || pos === "PF" || pos.includes("F-C");
  const guard = pos.includes("G") || pos === "PG" || pos === "SG";
  const stat = market.startsWith("q1") ? market.slice(2) : market;
  let mean: number;
  if (stat === "ast") mean = hubPasser && big ? 7 : big ? 2.5 : guard ? 4.5 : 2.2;
  else if (stat === "reb") mean = big ? 7.5 : guard ? 3.2 : 4.5;
  else if (stat === "3pm") mean = 1.6;
  else mean = guard ? 15 : big ? 12 : 13.5;
  if (market.startsWith("q1")) mean *= 0.26;
  return mean;
}

export function priorProbabilityAtRole(input: {
  market: string;
  line: number;
  position?: string;
  logs: PlayerGameLog[];
}): number {
  const modelLogs = logsForModelRates(input.logs);
  const hub = isHubPasser(input.logs, input.position ?? "");
  const mean = roleBaselineMean(input.market, input.position, hub);
  if (input.market === "pts" || input.market === "q1pts") {
    const sd = effectivePointsSd(mean, modelLogs);
    return probMarketOver(input.market, mean, input.line, { pointsSd: sd });
  }
  const dispersion = effectiveNbDispersion(
    input.market === "3pm" || input.market === "reb" || input.market === "ast" || input.market.startsWith("q1")
      ? (input.market as "reb" | "ast" | "3pm" | "q1pts" | "q1reb" | "q1ast")
      : "ast",
    modelLogs
  );
  return probMarketOver(input.market, mean, input.line, { dispersion });
}

export function shrinkModelProbability(input: {
  sampleP: number;
  market: string;
  line: number;
  position?: string;
  logs: PlayerGameLog[];
}): number {
  const n = logsForModelRates(input.logs).filter((g) => g.minutes >= 1).length;
  const prior = priorProbabilityAtRole(input);
  return shrinkSampleProbability(input.sampleP, prior, n);
}
