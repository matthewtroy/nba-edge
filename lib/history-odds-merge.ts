import { extractOddsBundles } from "../scripts/fetch/odds-events.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { historyQuotePrice, tagHistoryQuote } from "./history-odds-quote.js";

export function mergeRegionalHistoricalBundles(
  parts: { region: string; payload: unknown }[]
): Map<string, Record<string, HistoryOddsQuote>> {
  const merged = new Map<string, Record<string, HistoryOddsQuote>>();
  for (const { region, payload } of parts) {
    const { all } = extractOddsBundles([payload]);
    for (const [key, books] of all) {
      const row = merged.get(key) ?? {};
      for (const [bookie, price] of Object.entries(books)) {
        const bookKey = region === "au" ? bookie : `${bookie}@${region}`;
        const prev = row[bookKey];
        const prevPrice = historyQuotePrice(prev);
        if (prevPrice == null || price > prevPrice) {
          row[bookKey] = tagHistoryQuote(price, region);
        }
      }
      merged.set(key, row);
    }
  }
  return merged;
}

export function countPricedKeys(map: Map<string, Record<string, HistoryOddsQuote>>): number {
  let n = 0;
  for (const books of map.values()) {
    if (Object.values(books).some((q) => historyQuotePrice(q) > 1)) n += 1;
  }
  return n;
}