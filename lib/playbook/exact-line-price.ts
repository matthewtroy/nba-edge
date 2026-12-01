import type { PickLeg } from "../types.js";
import { bestExactLineAuPriceExBet365 } from "../best-line-bookie.js";
import {
  bestHistoryQuoteForKey,
  historyQuotePrice,
  type HistoryOddsQuote,
} from "../history-odds-quote.js";
import { legOddsLookupKey } from "../odds.js";

export function exactLinePreTipPrice(
  pick: PickLeg,
  historyOdds?: Map<string, Record<string, HistoryOddsQuote>> | null
): { price: number; bookie: string; source: "history" | "leg" } | null {
  const key = legOddsLookupKey(pick.playerName, pick.market, pick.line);
  const books =
    historyOdds?.get(key) ??
    historyOdds?.get(`${pick.playerName}|${pick.market}|${pick.line}`);
  if (books) {
    const best = bestHistoryQuoteForKey(books);
    if (best && best.price > 1) {
      return { price: best.price, bookie: best.bookie, source: "history" };
    }
  }
  if (pick.bookiePrices) {
    let bestPrice = 0;
    let bestBookie = "";
    for (const [bookie, raw] of Object.entries(pick.bookiePrices)) {
      const p = typeof raw === "number" ? raw : historyQuotePrice(raw);
      if (p > bestPrice) {
        bestPrice = p;
        bestBookie = bookie;
      }
    }
    if (bestPrice > 1) return { price: bestPrice, bookie: bestBookie, source: "leg" };
  }
  const au = bestExactLineAuPriceExBet365(pick);
  if (au && au.price > 1) return { price: au.price, bookie: au.bookie, source: "leg" };
  if (pick.bestPrice != null && pick.bestPrice > 1 && pick.bestBookie) {
    return { price: pick.bestPrice, bookie: pick.bestBookie, source: "leg" };
  }
  return null;
}