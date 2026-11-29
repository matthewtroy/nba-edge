import { legOddsLookupKey, normalizeLegMarket } from "./odds.js";
import { normalizePlayerName } from "./player-names.js";
import { legPriceAtBookie } from "./single-bookie.js";
import type { PickLeg } from "./types.js";

export function lookupLegPriceFromAllOdds(
  allOdds: Map<string, Record<string, number>> | Record<string, Record<string, number>>,
  leg: PickLeg,
  bookie?: string
): { price: number; bookie: string } | null {
  const map =
    allOdds instanceof Map ? allOdds : new Map(Object.entries(allOdds));
  const key = legOddsLookupKey(leg.playerName, normalizeLegMarket(leg.market), leg.line);
  const books = map.get(key);
  if (!books) return null;
  if (bookie) {
    const p = legPriceAtBookie({ ...leg, bookiePrices: books }, bookie);
    if (p != null && p > 1) return { price: p, bookie };
  }
  let best: { price: number; bookie: string } | null = null;
  for (const [b, price] of Object.entries(books)) {
    if (price <= 1) continue;
    if (!best || price > best.price) best = { price, bookie: b };
  }
  return best;
}

export function bestPriceAcrossBookies(
  allOdds: Map<string, Record<string, number>> | Record<string, Record<string, number>>,
  leg: PickLeg
): number | null {
  return lookupLegPriceFromAllOdds(allOdds, leg)?.price ?? null;
}

/** Normalize keys from extractOddsBundles `all` map. */
export function legLookupKeyForPick(leg: PickLeg): string {
  return legOddsLookupKey(leg.playerName, normalizeLegMarket(leg.market), leg.line);
}

export function displayPlayerKey(name: string): string {
  return normalizePlayerName(name);
}