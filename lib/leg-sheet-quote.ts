import type { PickLeg } from "./types.js";
import { bestLineBookieChip } from "./best-line-bookie.js";
import { bookieTieKey, bookieTieRank } from "./bookie-display.js";
import { AU_BOOKMAKERS } from "./types.js";
import { canonBookiePrices } from "./bookie-totals.js";

export type LegSheetBookieOption = { bookie: string; price: number };

/** Every AU bookie with a price on this leg's exact line, best price first. */
export function legSheetBookieOptions(leg: PickLeg): LegSheetBookieOption[] {
  const raw = leg.bookiePrices;
  if (!raw) {
    if (leg.bestBookie && leg.bestPrice != null && leg.bestPrice > 1) {
      return [{ bookie: leg.bestBookie, price: leg.bestPrice }];
    }
    return [];
  }
  const canon = canonBookiePrices(raw);
  const out = new Map<string, number>();
  for (const book of AU_BOOKMAKERS) {
    const price = canon[book];
    if (price != null && price > 1) out.set(book, price);
  }
  for (const [name, price] of Object.entries(raw)) {
    if (price <= 1) continue;
    const key = bookieTieKey(name);
    if ((AU_BOOKMAKERS as readonly string[]).includes(key)) continue;
    const prev = out.get(key);
    if (prev == null || price > prev) out.set(key, price);
  }
  const entries = [...out.entries()].map(([bookie, price]) => ({ bookie, price }));
  entries.sort((a, b) => {
    if (b.price !== a.price) return b.price - a.price;
    return bookieTieRank(a.bookie) - bookieTieRank(b.bookie);
  });
  return entries;
}

/** Default bookie for the sheet: multi's bookie when priced, else best at line. */
export function legSheetDefaultBookie(
  leg: PickLeg,
  quoteBookie?: string
): LegSheetBookieOption | null {
  const options = legSheetBookieOptions(leg);
  if (!options.length) return null;
  if (quoteBookie) {
    const match = options.find((o) => o.bookie === quoteBookie);
    if (match) return match;
  }
  const best = bestLineBookieChip(leg);
  if (best) {
    const match = options.find((o) => o.bookie === best.bookie);
    if (match) return match;
  }
  return options[0] ?? null;
}

export function legSheetPriceAboveFair(price: number, fairPrice: number): boolean {
  return price > fairPrice;
}