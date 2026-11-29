/** Summarize which AU bookmakers returned each market on a probed event (no I/O). */

export interface MarketProbeRow {
  market: string;
  bookies: string[];
}

export function summarizeEventMarketProbe(event: unknown): MarketProbeRow[] {
  if (!event) return [];
  const e = event as {
      bookmakers?: {
        title: string;
        markets?: { key: string; outcomes?: unknown[] }[];
      }[];
  };
  const byMarket = new Map<string, Set<string>>();
  for (const bm of e.bookmakers ?? []) {
    if (bm.title.toLowerCase().includes("bet365")) continue;
    for (const m of bm.markets ?? []) {
      if (!m.outcomes?.length) continue;
      const set = byMarket.get(m.key) ?? new Set();
      set.add(bm.title);
      byMarket.set(m.key, set);
    }
  }
  return [...byMarket.entries()]
    .map(([market, bookies]) => ({
      market,
      bookies: [...bookies].sort(),
    }))
    .sort((a, b) => a.market.localeCompare(b.market));
}

export function probeIncludedExtraMarkets(rows: MarketProbeRow[]): string[] {
  const has = (key: string) => rows.some((r) => r.market === key && r.bookies.length > 0);
  const out: string[] = [];
  if (has("player_double_double")) out.push("player_double_double");
  if (has("player_triple_double")) out.push("player_triple_double");
  if (has("player_points_q1")) out.push("player_points_q1");
  if (has("player_rebounds_q1")) out.push("player_rebounds_q1");
  if (has("player_assists_q1")) out.push("player_assists_q1");
  return out;
}

const Q1_PROBE_KEYS = [
  "player_points_q1",
  "player_rebounds_q1",
  "player_assists_q1",
] as const;

export function q1MarketsFromProbe(rows: MarketProbeRow[]): {
  enabled: boolean;
  markets: string[];
  bookies: string[];
} {
  const markets: string[] = [];
  const bookies = new Set<string>();
  for (const key of Q1_PROBE_KEYS) {
    const row = rows.find((r) => r.market === key && r.bookies.length > 0);
    if (row) {
      markets.push(key);
      for (const b of row.bookies) bookies.add(b);
    }
  }
  return {
    enabled: markets.length > 0,
    markets,
    bookies: [...bookies].sort(),
  };
}

export function formatQ1MarketsAdminNote(
  enabled: boolean,
  bookies: string[]
): string {
  if (enabled) {
    const who = bookies.length ? bookies.join(", ") : "AU bookie";
    return `Q1 markets: on (${who})`;
  }
  return "Q1 markets: off: no AU bookie";
}