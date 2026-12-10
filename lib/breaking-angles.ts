import type { PickLeg } from "./types.js";
import { bestPriceAtMyBookie, myFeedBookies } from "./my-bookies.js";
import type { NewsBeneficiary } from "./absence-angle-engine.js";
import type { NewsEvent } from "./news-events.js";
import { legEligibleForPublishedValue } from "./l10-band-clamp.js";

export type BreakingAngle = {
  at: string;
  absence: string;
  absencePlayerId: string;
  beneficiary: string;
  beneficiaryId: string;
  market: string;
  line: number;
  rung: string;
  bookie: string;
  price: number;
  fair: number;
  evidence: string;
};

const MARKETS = new Set(["pts", "ast", "reb", "3pm", "dd", "td"]);

export function bestMyBookiePrice(leg: PickLeg): { price: number; bookie: string } | null {
  let best: { price: number; bookie: string } | null = null;
  const prices = leg.bookiePrices ?? {};
  for (const name of myFeedBookies()) {
    const fromAlias = bestPriceAtMyBookie(prices, name);
    const direct =
      leg.bestBookie?.toLowerCase() === name.toLowerCase() ? leg.bestPrice : undefined;
    const price = fromAlias ?? direct;
    if (price != null && price > 1 && (best == null || price > best.price)) {
      best = { price, bookie: name };
    }
  }
  return best;
}

/** Rungs still offered at or above the absence-adjusted fair at my bookies. */
export function breakingAnglesFromPicks(input: {
  at: string;
  events: NewsEvent[];
  beneficiaries: (NewsBeneficiary & { absentPlayerId: string })[];
  picks: PickLeg[];
}): BreakingAngle[] {
  const angles: BreakingAngle[] = [];
  for (const ben of input.beneficiaries) {
    const event = input.events.find((e) => e.playerId === ben.absentPlayerId);
    if (!event) continue;
    for (const leg of input.picks) {
      if (leg.playerId !== ben.playerId || !MARKETS.has(leg.market)) continue;
      if (!legEligibleForPublishedValue(leg)) continue;
      const quote = bestMyBookiePrice(leg);
      if (!quote || !(leg.fairPrice > 1)) continue;
      if (quote.price + 1e-9 < leg.fairPrice) continue;
      angles.push({
        at: input.at,
        absence: `${event.playerName} ${event.fromStatus} → ${event.toStatus}`,
        absencePlayerId: event.playerId,
        beneficiary: ben.playerName,
        beneficiaryId: ben.playerId,
        market: leg.market,
        line: leg.line,
        rung:
          leg.market === "dd"
            ? "Double-double"
            : leg.market === "td"
              ? "Triple-double"
              : `${leg.market} ${leg.line}+`,
        bookie: quote.bookie,
        price: quote.price,
        fair: leg.fairPrice,
        evidence: ben.evidence,
      });
    }
  }
  return angles;
}
