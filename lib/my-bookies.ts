import fs from "fs";
import path from "path";

export type MyBookieConfig = {
  displayBookies: string[];
  feedAliases: Record<string, string[]>;
  excludeFromMyBookies: string[];
  manualQ1Bookie: string;
};

const CONFIG = path.join(import.meta.dirname, "..", "config/my-bookies.json");

const DEFAULT_CONFIG: MyBookieConfig = {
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
  },
  excludeFromMyBookies: ["TABtouch", "Picklebet", "Unibet", "Bet Right", "Neds", "Ladbrokes"],
  manualQ1Bookie: "bet365",
};

export function loadMyBookieConfig(rootDir?: string): MyBookieConfig {
  const file = rootDir ? path.join(rootDir, "config/my-bookies.json") : CONFIG;
  if (!fs.existsSync(file)) return DEFAULT_CONFIG;
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/** Bookies used for cards, chips, value singles, Angle board, and alerts. */
export function myFeedBookies(rootDir?: string): readonly string[] {
  return loadMyBookieConfig(rootDir).displayBookies;
}

export function isExcludedFromMyBookies(bookie: string, rootDir?: string): boolean {
  const cfg = loadMyBookieConfig(rootDir);
  return cfg.excludeFromMyBookies.some(
    (x) => x.toLowerCase() === bookie.toLowerCase()
  );
}

/** Resolve virtual bookie to concrete feed keys (e.g. Ladbrokes/Neds). */
export function myBookieFeedKeys(bookie: string, rootDir?: string): string[] {
  const cfg = loadMyBookieConfig(rootDir);
  const aliases = cfg.feedAliases[bookie];
  if (aliases?.length) return aliases;
  return [bookie];
}

export function bestPriceAtMyBookie(
  bookiePrices: Record<string, number> | undefined,
  bookie: string,
  rootDir?: string
): number | undefined {
  if (!bookiePrices) return undefined;
  const keys = new Set(myBookieFeedKeys(bookie, rootDir).map((k) => k.toLowerCase()));
  let best: number | undefined;
  for (const [raw, p] of Object.entries(bookiePrices)) {
    if (p <= 1) continue;
    if (keys.has(raw.toLowerCase()) && (best == null || p > best)) best = p;
  }
  return best;
}

/** Best my-bookie price for a leg (for Angle board / cards). */
/** Expand Ladbrokes/Neds virtual entry for builders that store a concrete bookie id. */
export function cardBookieCandidates(rootDir?: string): string[] {
  const out: string[] = [];
  for (const b of myFeedBookies(rootDir)) {
    if (b === "Ladbrokes/Neds") {
      out.push("Ladbrokes", "Neds");
    } else if (b === "Dabble") {
      out.push("Dabble");
    } else if (!isExcludedFromMyBookies(b, rootDir)) {
      out.push(b);
    }
  }
  return out;
}

export function legBestMyBookieQuote(
  bookiePrices: Record<string, number> | undefined,
  rootDir?: string
): { bookie: string; price: number } | undefined {
  let best: { bookie: string; price: number } | undefined;
  for (const bookie of myFeedBookies(rootDir)) {
    const price = bestPriceAtMyBookie(bookiePrices, bookie, rootDir);
    if (price == null) continue;
    if (!best || price > best.price) best = { bookie, price };
  }
  return best;
}