import type { ResultsSlice } from "./results-types.js";

const MILESTONE_MARKETS = ["dd", "td"] as const;

export function sortedByMarketEntries(
  byMarket: ResultsSlice["valueLegs"]["byMarket"]
): [string, ResultsSlice["valueLegs"]["byMarket"][string]][] {
  const keys = new Set([...Object.keys(byMarket), ...MILESTONE_MARKETS]);
  return [...keys]
    .sort((a, b) => a.localeCompare(b))
    .map((m) => [m, byMarket[m] ?? { won: 0, lost: 0, void: 0, staked: 0, profit: 0, roi: null, legs: 0 }]);
}

export function milestoneMarketEmptyCopy(market: string, row: { legs: number }): string | null {
  if ((market === "dd" || market === "td") && row.legs === 0) return "No settled legs yet";
  return null;
}