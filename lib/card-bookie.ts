import type { PickLeg } from "./types.js";
import { AU_BOOKMAKERS } from "./types.js";
import { cardBookieCandidates } from "./my-bookies.js";
import {
  combinedPriceForBookie,
  combinedPriceForBookieWithCatalog,
  legPriceAtBookie,
} from "./single-bookie.js";

/** Bookies with API odds in the feed (not manual-entry). */
export const FEED_BOOKIES = AU_BOOKMAKERS.filter((b) => b !== "bet365");

/** My bookies for official cards / multis / alerts (concrete feed keys, no TABtouch etc.). */
export const CARD_FEED_BOOKIES = cardBookieCandidates();

export function isFeedBookie(bookie?: string): boolean {
  return bookie != null && bookie !== "bet365";
}

export function bestFeedMultiQuote(
  legs: PickLeg[],
  catalog?: PickLeg[]
): { bookie: string; total: number } | undefined {
  const pool = catalog ?? legs;
  let best: { bookie: string; total: number } | undefined;
  for (const bookie of CARD_FEED_BOOKIES) {
    const total = combinedPriceForBookieWithCatalog(legs, bookie, pool);
    if (total == null) continue;
    if (!best || total > best.total) best = { bookie, total };
  }
  return best;
}

export function feedBookieForLeg(leg: PickLeg, cardBookie?: string): string | undefined {
  if (isFeedBookie(cardBookie)) return cardBookie;
  if (isFeedBookie(leg.bestBookie)) return leg.bestBookie;
  return undefined;
}

export const NO_AU_MULTI_REASON = "No single AU bookie prices every leg";

/** Feed bookie that prices the most legs on the slate. */
export function bookieWithMostCoverage(picks: PickLeg[]): string {
  const scores = new Map<string, number>();
  for (const leg of picks) {
    for (const bookie of FEED_BOOKIES) {
      if (legPriceAtBookie(leg, bookie) != null) {
        scores.set(bookie, (scores.get(bookie) ?? 0) + 1);
      }
    }
  }
  let best = FEED_BOOKIES[0];
  let max = -1;
  for (const bookie of FEED_BOOKIES) {
    const n = scores.get(bookie) ?? 0;
    if (n > max) {
      max = n;
      best = bookie;
    }
  }
  return best;
}