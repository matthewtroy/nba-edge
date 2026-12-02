import type { PickLeg } from "./types.js";
import { legOddsLookupKey } from "./odds.js";
import { exactLinePreTipPrice } from "./playbook/exact-line-price.js";
import { historyQuotePrice, type HistoryOddsQuote } from "./history-odds-quote.js";
import { PLAYBOOK_MIN_RUNG_PRICE } from "./playbook/rung-selection.js";

/** User-facing AU book subset for discovery pool (best among listed). */
export const DISCOVERY_AU_BOOKMAKERS = [
  "Sportsbet",
  "Ladbrokes",
  "Neds",
  "TAB",
  "TABtouch",
  "PointsBet",
  "Betr",
  "Dabble",
  "Picklebet",
] as const;

function bookAllowed(name: string): boolean {
  const n = name.toLowerCase();
  return DISCOVERY_AU_BOOKMAKERS.some((b) => n.includes(b.toLowerCase()) || name === b);
}

export function discoveryBestAuPrice(
  pick: PickLeg,
  historyOdds: Map<string, Record<string, HistoryOddsQuote>> | null | undefined
): { price: number; bookie: string } | null {
  const key = legOddsLookupKey(pick.playerName, pick.market, pick.line);
  const books = historyOdds?.get(key) ?? historyOdds?.get(`${pick.playerName}|${pick.market}|${pick.line}`);
  let best = 0;
  let bestBookie = "";
  if (books) {
    for (const [bookie, q] of Object.entries(books)) {
      if (!bookAllowed(bookie)) continue;
      const p = historyQuotePrice(q);
      if (p > best) {
        best = p;
        bestBookie = bookie;
      }
    }
  }
  if (best >= PLAYBOOK_MIN_RUNG_PRICE) {
    return { price: best, bookie: bestBookie };
  }
  const fallback = exactLinePreTipPrice(pick, historyOdds);
  if (fallback && fallback.price >= PLAYBOOK_MIN_RUNG_PRICE && bookAllowed(fallback.bookie)) {
    return { price: fallback.price, bookie: fallback.bookie };
  }
  return null;
}