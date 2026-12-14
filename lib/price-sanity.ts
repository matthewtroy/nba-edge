import type { PickLeg } from "./types.js";
import { median as medianNums } from "./bet-scorecard.js";

/** Picks flag — excluded from Home / official card builders. */
export const CHECK_PRICE_TAG = "Check price";

/** Legacy tag from fair×1.6 heuristics — treat as Check price. */
export const CHECK_PRICES_LEGACY_TAG = "Check prices";

const LAD = "ladbrokes";
const NEDS = "neds";

export function isCheckPriceLeg(leg: PickLeg): boolean {
  const tags = leg.tags ?? [];
  return tags.includes(CHECK_PRICE_TAG) || tags.includes(CHECK_PRICES_LEGACY_TAG);
}

/**
 * Collapse Ladbrokes + Neds into one source when they quote the same price
 * (identical TABCorp ladder). Distinct prices stay as two sources.
 */
export function bookiePriceSources(
  bookiePrices: Record<string, number> | undefined
): { source: string; price: number }[] {
  if (!bookiePrices) return [];
  const entries = Object.entries(bookiePrices).filter(([, p]) => p != null && p > 1);
  let lad: number | undefined;
  let neds: number | undefined;
  const rest: { source: string; price: number }[] = [];
  for (const [b, p] of entries) {
    const k = b.toLowerCase();
    if (k === LAD) lad = p;
    else if (k === NEDS) neds = p;
    else rest.push({ source: b, price: p });
  }
  if (lad != null && neds != null && Math.abs(lad - neds) < 1e-9) {
    rest.push({ source: "Ladbrokes/Neds", price: lad });
  } else {
    if (lad != null) rest.push({ source: "Ladbrokes", price: lad });
    if (neds != null) rest.push({ source: "Neds", price: neds });
  }
  return rest;
}

/** Median of other sources at this line (Lad/Neds collapsed when identical). */
export function medianOtherBookiePrice(
  bookiePrices: Record<string, number> | undefined,
  excludeSource: string
): number | null {
  const sources = bookiePriceSources(bookiePrices);
  const excl = excludeSource.toLowerCase();
  const others = sources
    .filter((s) => {
      const k = s.source.toLowerCase();
      if (k === excl) return false;
      if (excl === "ladbrokes/neds" && (k === LAD || k === NEDS || k === "ladbrokes/neds")) {
        return false;
      }
      if ((excl === LAD || excl === NEDS) && k === "ladbrokes/neds") return false;
      return true;
    })
    .map((s) => s.price);
  return medianNums(others);
}

/** True when this bookie's price is > 1.6× the median of other sources at the line. */
export function priceExceedsMedianOthers(
  bookiePrices: Record<string, number> | undefined,
  bookie: string,
  price: number
): boolean {
  const mid = medianOtherBookiePrice(bookiePrices, bookie);
  if (mid == null || mid <= 1) return false;
  return price > mid * 1.6 + 1e-9;
}

/**
 * True when this rung is only offered by one source and sits above the
 * 2nd-highest rung any other source offers for the same player+market.
 */
export function isLoneBookieBeyondSecondHighestRung(
  leg: PickLeg,
  catalog: PickLeg[]
): boolean {
  const offering = bookiePriceSources(leg.bookiePrices);
  if (offering.length !== 1) return false;

  const same = catalog.filter(
    (p) => p.playerId === leg.playerId && p.market === leg.market && p.gameId === leg.gameId
  );

  const maxBySource = new Map<string, number>();
  for (const p of same) {
    for (const s of bookiePriceSources(p.bookiePrices)) {
      maxBySource.set(s.source, Math.max(maxBySource.get(s.source) ?? 0, p.line));
    }
  }

  const maxes = [...maxBySource.values()].sort((a, b) => b - a);
  if (maxes.length < 2) return false;
  const secondHighest = maxes[1]!;
  return leg.line > secondHighest + 1e-9;
}

/** Any bookie on the leg is an outlier vs median others, or lone high rung. */
export function legNeedsCheckPrice(leg: PickLeg, catalog: PickLeg[]): boolean {
  const sources = bookiePriceSources(leg.bookiePrices);
  for (const s of sources) {
    if (priceExceedsMedianOthers(leg.bookiePrices, s.source, s.price)) return true;
  }
  if (isLoneBookieBeyondSecondHighestRung(leg, catalog)) return true;
  return false;
}

/** Stamp Check price on flagged legs (idempotent). */
export function applyCheckPriceFlags(picks: PickLeg[]): number {
  let n = 0;
  for (const leg of picks) {
    if (!legNeedsCheckPrice(leg, picks)) continue;
    leg.tags = leg.tags ?? [];
    if (!leg.tags.includes(CHECK_PRICE_TAG)) {
      leg.tags.push(CHECK_PRICE_TAG);
      n += 1;
    }
    leg.tags = leg.tags.filter((t) => t !== CHECK_PRICES_LEGACY_TAG);
  }
  return n;
}

/**
 * After merging latest quotes: drop prices from bookies that refreshed
 * (Odds API last_update present) but no longer quote this rung.
 */
export function dropStaleBookiePrices(
  merged: Map<string, Record<string, number>>,
  latest: Map<string, Record<string, number>>,
  bookiesRefreshed: Set<string>
): Map<string, Record<string, number>> {
  if (!bookiesRefreshed.size) return merged;
  const refreshed = new Set([...bookiesRefreshed].map((b) => b.toLowerCase()));
  const out = new Map<string, Record<string, number>>();

  for (const [key, prices] of merged) {
    const lat = latest.get(key) ?? {};
    const latLower = new Map(
      Object.entries(lat)
        .filter(([, p]) => p > 1)
        .map(([b, p]) => [b.toLowerCase(), p] as const)
    );
    const next: Record<string, number> = {};
    for (const [b, p] of Object.entries(prices)) {
      if (p <= 1) continue;
      const k = b.toLowerCase();
      if (refreshed.has(k) && !latLower.has(k)) continue;
      next[b] = p;
    }
    if (Object.keys(next).length) out.set(key, next);
  }
  return out;
}

/** Bookmaker titles present in an Odds API event payload (have last_update). */
export function bookiesRefreshedFromPayloads(payloads: unknown[]): Set<string> {
  const out = new Set<string>();
  for (const ev of payloads) {
    if (!ev) continue;
    const e = ev as {
      bookmakers?: { title?: string; last_update?: string }[];
    };
    for (const bm of e.bookmakers ?? []) {
      if (!bm.title) continue;
      if (bm.title.toLowerCase().includes("bet365")) continue;
      if (bm.last_update) out.add(bm.title);
    }
  }
  return out;
}
