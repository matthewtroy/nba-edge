/** Serialized history odds: legacy plain decimal or tagged with source region. */

export type HistoryOddsQuote = number | { price: number; region?: string };

export function historyQuotePrice(q: HistoryOddsQuote | undefined): number {
  if (q == null) return 0;
  if (typeof q === "number") return q;
  return q.price;
}

export function historyQuoteRegion(q: HistoryOddsQuote | undefined): string | undefined {
  if (q == null || typeof q === "number") return undefined;
  return q.region;
}

export function tagHistoryQuote(price: number, region: string): HistoryOddsQuote {
  return { price, region };
}

/** Prefer AU bookmaker quotes, then highest decimal. */
export function bestHistoryQuoteForKey(
  books: Record<string, HistoryOddsQuote>
): { price: number; bookie: string; region?: string } | null {
  const au: { price: number; bookie: string; region?: string }[] = [];
  const us: { price: number; bookie: string; region?: string }[] = [];
  const other: { price: number; bookie: string; region?: string }[] = [];
  for (const [bookie, q] of Object.entries(books)) {
    const price = historyQuotePrice(q);
    if (price <= 1) continue;
    const region = historyQuoteRegion(q);
    const row = { price, bookie, region };
    if (region === "au") au.push(row);
    else if (region === "us") us.push(row);
    else other.push(row);
  }
  const pick = (arr: typeof au) =>
    arr.sort((a, b) => b.price - a.price)[0] ?? null;
  return pick(au) ?? pick(us) ?? pick(other);
}

export function normalizeHistoryOddsMap(
  raw: Record<string, Record<string, HistoryOddsQuote>>
): Map<string, Record<string, HistoryOddsQuote>> {
  const map = new Map<string, Record<string, HistoryOddsQuote>>();
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v === "object") map.set(k, { ...v });
  }
  return map;
}