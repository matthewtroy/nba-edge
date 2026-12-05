import type { PickLeg } from "./types.js";
import { canonBookiePrices } from "./bookie-totals.js";
import { bookieShortDisplayName, bookieTieKey, bookieTieRank } from "./bookie-display.js";
import { legBestMyBookieQuote } from "./my-bookies.js";
import { formatBettablePrice } from "./bettable-price.js";
import { AU_BOOKMAKERS } from "./types.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import {
  bookieHighProbMeetsFair,
  bookiePriceMeetsMinEdge,
} from "./pricing-config.js";

export interface BestLineBookieChip {
  bookie: string;
  price: number;
  label: string;
  tieCount: number;
}

function pricedEntriesAtExactLine(leg: PickLeg): { key: string; price: number }[] {
  const raw = leg.bookiePrices;
  const out = new Map<string, number>();

  const canon = canonBookiePrices(raw);
  for (const book of AU_BOOKMAKERS) {
    const price = canon[book];
    if (price != null && price > 1) out.set(book, price);
  }

  if (raw) {
    for (const [name, price] of Object.entries(raw)) {
      if (price <= 1) continue;
      const key = bookieTieKey(name);
      if ((AU_BOOKMAKERS as readonly string[]).includes(key)) continue;
      const prev = out.get(key);
      if (prev == null || price > prev) out.set(key, price);
    }
  }

  if (!out.size && leg.bestPrice != null && leg.bestPrice > 1 && leg.bestBookie) {
    out.set(bookieTieKey(leg.bestBookie), leg.bestPrice);
  }

  return [...out.entries()].map(([key, price]) => ({ key, price }));
}

/** Best AU price at this leg's exact line (ex bet365); same source as leg sheet / SGMs. */
export function bestExactLineAuPriceExBet365(
  leg: PickLeg
): { price: number; bookie: string } | null {
  const entries = pricedEntriesAtExactLine(leg).filter((e) => e.key !== "bet365");
  if (!entries.length) return null;
  const max = Math.max(...entries.map((e) => e.price));
  const tied = entries.filter((e) => e.price === max);
  tied.sort((a, b) => bookieTieRank(a.key) - bookieTieRank(b.key));
  const winner = tied[0]!;
  return { price: max, bookie: winner.key };
}

/** Best AU price at this leg's line; ties break on bookie order, label is short name only. */
/** Decimal price at this leg's exact line for one AU bookie (no nearest rung). */
export function legExactLinePriceAtBookie(
  leg: PickLeg,
  bookie: string
): number | undefined {
  const key = bookieTieKey(bookie);
  for (const e of pricedEntriesAtExactLine(leg)) {
    if (bookieTieKey(e.key) === key) return e.price;
  }
  return undefined;
}

/** Product of exact-line leg prices; undefined if any leg missing at the bookie. */
export function combinedExactLineAtBookie(
  legs: PickLeg[],
  bookie: string
): number | undefined {
  if (!legs.length) return undefined;
  let total = 1;
  for (const leg of legs) {
    const p = legExactLinePriceAtBookie(leg, bookie);
    if (p == null || p <= 1) return undefined;
    total *= p;
  }
  return total;
}

export function legMeetsExactLineBookieEdge(
  leg: PickLeg,
  bookie: string
): boolean {
  const price = legExactLinePriceAtBookie(leg, bookie);
  if (price == null || price <= 1) return false;
  const fair = edgeFairPrice(leg);
  if (bookiePriceMeetsMinEdge(price, fair)) return true;
  return bookieHighProbMeetsFair(price, fair, leg.probability);
}

/** Picks row chip: my-bookie price and the pull time. */
export function formatBestLineForPicks(leg: PickLeg): string | null {
  const mine = legBestMyBookieQuote(leg.bookiePrices);
  if (!mine) return null;
  return formatBettablePrice(mine.bookie, mine.price, leg.oddsPulledAt);
}

/** User-facing label: best AU feed price vs best on viewer my-bookies. */
export function formatBestVsYourBookieLine(
  leg: PickLeg,
  myBookie?: string
): string | null {
  const best = bestLineBookieChip(leg);
  if (!best) return null;
  const my = legBestMyBookieQuote(leg.bookiePrices);
  const bestPart = `Best: $${best.price.toFixed(2)} ${best.label}`;
  if (!my || my.price <= 1) return bestPart;
  const myShort = bookieShortDisplayName(my.bookie);
  if (
    bookieTieKey(my.bookie) === bookieTieKey(best.bookie) &&
    Math.abs(my.price - best.price) < 0.02
  ) {
    return bestPart;
  }
  return `${bestPart} · Your best: $${my.price.toFixed(2)} ${myShort}`;
}

export function bestLineBookieChip(leg: PickLeg): BestLineBookieChip | null {
  const entries = pricedEntriesAtExactLine(leg);
  if (!entries.length) return null;
  const max = Math.max(...entries.map((e) => e.price));
  const tied = entries.filter((e) => e.price === max);
  tied.sort((a, b) => bookieTieRank(a.key) - bookieTieRank(b.key));
  const winner = tied[0]!;
  const tieExtra = tied.length - 1;
  const short = bookieShortDisplayName(winner.key);
  return {
    bookie: winner.key,
    price: max,
    label: short,
    tieCount: tieExtra,
  };
}