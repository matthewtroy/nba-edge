import type { InjuryStatus } from "./types.js";

/** P(player sits) for contingent blended fair on Q/D rotation legs. */
export function pOutWeightForStatus(status: InjuryStatus | string): number {
  switch (status) {
    case "Probable":
      return 0.1;
    case "Questionable":
      return 0.5;
    case "Doubtful":
      return 0.8;
    case "Out":
      return 1;
    default:
      return 0;
  }
}

export function blendedSitProbability(
  pOut: number,
  pIfOut: number,
  pIfPlays: number
): number {
  const w = Math.min(1, Math.max(0, pOut));
  return w * pIfOut + (1 - w) * pIfPlays;
}

export function fairPriceFromProbability(p: number): number {
  if (p <= 0) return 99;
  return Math.round((1 / p) * 100) / 100;
}