import bookiesJson from "../config/my-bookies.json";

export type MyBookieConfig = {
  displayBookies: string[];
  feedAliases: Record<string, string[]>;
  excludeFromMyBookies: string[];
  manualQ1Bookie: string;
};

export const DEFAULT_CONFIG: MyBookieConfig = {
  displayBookies: [
    "Sportsbet",
    "Ladbrokes/Neds",
    "TAB",
    "PointsBet",
    "Betr",
    "Dabble",
  ],
  feedAliases: {
    "Ladbrokes/Neds": ["Ladbrokes", "Neds"],
    Dabble: ["Dabble AU", "dabble"],
    PointsBet: ["PointsBet", "PointsBet (AU)", "pointsbet (au)", "pointsbet"],
  },
  excludeFromMyBookies: ["TABtouch", "Picklebet", "Unibet", "Bet Right", "Neds", "Ladbrokes"],
  manualQ1Bookie: "bet365",
};

const RESOLVED_CONFIG: MyBookieConfig = {
  ...DEFAULT_CONFIG,
  ...(bookiesJson as Partial<MyBookieConfig>),
};

/** Embedded config for the Vite app and lib code (no filesystem). */
export function loadMyBookieConfig(): MyBookieConfig {
  return RESOLVED_CONFIG;
}

/** Bookies used for cards, chips, value singles, Angle board, and alerts. */
export function myFeedBookies(): readonly string[] {
  return RESOLVED_CONFIG.displayBookies;
}

export function isExcludedFromMyBookies(bookie: string): boolean {
  return RESOLVED_CONFIG.excludeFromMyBookies.some(
    (x) => x.toLowerCase() === bookie.toLowerCase()
  );
}

/** Resolve virtual bookie to concrete feed keys (e.g. Ladbrokes/Neds). */
export function myBookieFeedKeys(bookie: string): string[] {
  const aliases = RESOLVED_CONFIG.feedAliases[bookie];
  if (aliases?.length) return aliases;
  return [bookie];
}

export function bestPriceAtMyBookie(
  bookiePrices: Record<string, number> | undefined,
  bookie: string
): number | undefined {
  if (!bookiePrices) return undefined;
  const keys = new Set(myBookieFeedKeys(bookie).map((k) => k.toLowerCase()));
  let best: number | undefined;
  for (const [raw, p] of Object.entries(bookiePrices)) {
    if (p <= 1) continue;
    if (keys.has(raw.toLowerCase()) && (best == null || p > best)) best = p;
  }
  return best;
}

/** Expand Ladbrokes/Neds virtual entry for builders that store a concrete bookie id. */
export function cardBookieCandidates(): string[] {
  const out: string[] = [];
  for (const b of myFeedBookies()) {
    if (b === "Ladbrokes/Neds") {
      out.push("Ladbrokes", "Neds");
    } else if (b === "Dabble") {
      out.push("Dabble");
    } else if (!isExcludedFromMyBookies(b)) {
      out.push(b);
    }
  }
  return out;
}

export function legBestMyBookieQuote(
  bookiePrices: Record<string, number> | undefined
): { bookie: string; price: number } | undefined {
  let best: { bookie: string; price: number } | undefined;
  for (const bookie of myFeedBookies()) {
    const price = bestPriceAtMyBookie(bookiePrices, bookie);
    if (price == null) continue;
    if (!best || price > best.price) best = { bookie, price };
  }
  return best;
}