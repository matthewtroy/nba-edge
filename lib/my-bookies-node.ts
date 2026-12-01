import fs from "fs";
import path from "path";
import type { MyBookieConfig } from "./my-bookies.js";
import { DEFAULT_CONFIG } from "./my-bookies.js";

const CONFIG = path.join(import.meta.dirname, "..", "config/my-bookies.json");

/** Load my-bookies config from disk (scripts and tests only). */
export function loadMyBookieConfigFromDisk(rootDir?: string): MyBookieConfig {
  const file = rootDir ? path.join(rootDir, "config/my-bookies.json") : CONFIG;
  if (!fs.existsSync(file)) return DEFAULT_CONFIG;
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function myFeedBookiesOnDisk(rootDir?: string): readonly string[] {
  return loadMyBookieConfigFromDisk(rootDir).displayBookies;
}

export function isExcludedFromMyBookiesOnDisk(bookie: string, rootDir?: string): boolean {
  const cfg = loadMyBookieConfigFromDisk(rootDir);
  return cfg.excludeFromMyBookies.some((x) => x.toLowerCase() === bookie.toLowerCase());
}

export function myBookieFeedKeysOnDisk(bookie: string, rootDir?: string): string[] {
  const cfg = loadMyBookieConfigFromDisk(rootDir);
  const aliases = cfg.feedAliases[bookie];
  if (aliases?.length) return aliases;
  return [bookie];
}

export function bestPriceAtMyBookieOnDisk(
  bookiePrices: Record<string, number> | undefined,
  bookie: string,
  rootDir?: string
): number | undefined {
  if (!bookiePrices) return undefined;
  const keys = new Set(myBookieFeedKeysOnDisk(bookie, rootDir).map((k) => k.toLowerCase()));
  let best: number | undefined;
  for (const [raw, p] of Object.entries(bookiePrices)) {
    if (p <= 1) continue;
    if (keys.has(raw.toLowerCase()) && (best == null || p > best)) best = p;
  }
  return best;
}

export function legBestMyBookieQuoteOnDisk(
  bookiePrices: Record<string, number> | undefined,
  rootDir?: string
): { bookie: string; price: number } | undefined {
  let best: { bookie: string; price: number } | undefined;
  for (const bookie of myFeedBookiesOnDisk(rootDir)) {
    const price = bestPriceAtMyBookieOnDisk(bookiePrices, bookie, rootDir);
    if (price == null) continue;
    if (!best || price > best.price) best = { bookie, price };
  }
  return best;
}