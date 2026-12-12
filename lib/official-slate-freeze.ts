import type { PickLeg } from "./types.js";
import { legOddsLookupKey } from "./odds.js";
import { normalizePlayerName } from "./player-names.js";
import { countPricedPickLegs } from "./odds-cache-guard.js";
import type { OfficialCardFile } from "./official-card-time.js";

/** Published official card for this slate folder (not draft-only). */
export function officialSlateIsPublished(
  card: OfficialCardFile | null | undefined,
  tipDate: string
): boolean {
  if (!card || card.slateDate !== tipDate) return false;
  return Boolean(card.publishedAt ?? card.lockedAt);
}

/** After publish: keep picks/multis/SGMs; only refresh attached odds unless publishing again. */
export function shouldFreezeOfficialSlatePicks(input: {
  card: OfficialCardFile | null | undefined;
  tipDate: string;
  scoutDraft?: boolean;
  publishNow?: boolean;
  /** Explicit card rebuild (workflow republish_card / force_republish). */
  republishCard?: boolean;
  speedAtPublish?: boolean;
}): boolean {
  if (!officialSlateIsPublished(input.card, input.tipDate)) return false;
  if (input.scoutDraft) return false;
  if (input.publishNow || input.speedAtPublish || input.republishCard) return false;
  return true;
}

export function refreshFrozenPickPrices(
  picks: PickLeg[],
  best: Map<string, { price: number; bookie: string }>,
  all: Map<string, Record<string, number>>,
  oddsPulledAt?: string
): PickLeg[] {
  return picks.map((leg) => {
    const oddKey = legOddsLookupKey(leg.playerName, leg.market, leg.line);
    const displayKey = `${leg.playerName}|${leg.market}|${leg.line}`;
    const normKey = `${normalizePlayerName(leg.playerName)}|${leg.market}|${leg.line}`;
    const bestRow =
      best.get(oddKey) ?? best.get(displayKey) ?? best.get(normKey);
  const books =
      all.get(oddKey) ?? all.get(displayKey) ?? all.get(normKey);
    const next: PickLeg = {
      ...leg,
      bookiePrices: books && Object.keys(books).length
        ? { ...leg.bookiePrices, ...books }
        : leg.bookiePrices,
    };
    if (bestRow && bestRow.price > 1) {
      next.bestPrice = bestRow.price;
      next.bestBookie = bestRow.bookie;
      if (oddsPulledAt) next.oddsPulledAt = oddsPulledAt;
    }
    return next;
  });
}

export function officialPricedLegHalvingLine(input: {
  tipDate: string;
  priorPriced: number;
  nextPriced: number;
  officialPublished: boolean;
}): string | null {
  if (!input.officialPublished) return null;
  if (input.priorPriced < 8) return null;
  if (input.nextPriced >= input.priorPriced / 2) return null;
  return `::error::${input.tipDate} official priced legs dropped ${input.priorPriced} → ${input.nextPriced} (>50%)`;
}

export function countPricedLegsFromPicks(picks: PickLeg[]): number {
  return countPricedPickLegs(picks);
}