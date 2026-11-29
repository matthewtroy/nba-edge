import type { PickLeg } from "./types.js";
import { legPriceAtBookie } from "./single-bookie.js";

export type LegTier = "radiant" | "diamond" | "bronze" | "none";

/** Published snapshots may still carry legacy `gold` or `silver`. */
export type StoredLegTier = LegTier | "gold" | "silver";

export function normalizeLegTier(tier: StoredLegTier | undefined | null): LegTier {
  if (!tier || tier === "none") return "none";
  if (tier === "gold" || tier === "silver") return "bronze";
  return tier;
}

/** Exported leg-tier EV / probability gates. */
export const LEG_TIER_THRESHOLDS = {
  radiant: { minP: 0.55, minEv: 0.1 },
  diamond: { minP: 0.45, minEv: 0.07 },
  bronze: { minP: 0.33, minEv: 0.04 },
} as const;

export const LEG_TIER_LABEL: Record<LegTier, string> = {
  radiant: "Radiant",
  diamond: "Diamond",
  bronze: "Bronze",
  none: "",
};

/** Card averaging: none=1, Bronze=2, Diamond=3, Radiant=4. */
export const LEG_TIER_POINTS: Record<LegTier, number> = {
  none: 1,
  bronze: 2,
  diamond: 3,
  radiant: 4,
};

export const TIER_RANK: Record<LegTier, number> = LEG_TIER_POINTS;

function hitSampleFromTicks(
  ticks: ("hit" | "miss" | "na")[] | undefined
): { hits: number; n: number } | null {
  if (!ticks?.length) return null;
  let hits = 0;
  let n = 0;
  for (const t of ticks) {
    if (t === "na") continue;
    n += 1;
    if (t === "hit") hits += 1;
  }
  return n >= 3 ? { hits, n } : null;
}

/** Beta(2,2) shrink on L10 + season clears at line (Q1 season when present). */
export function regressedHitRateAtLine(leg: PickLeg): number | null {
  const l10 = hitSampleFromTicks(leg.recentTenVsLine);
  let hits = l10?.hits ?? 0;
  let n = l10?.n ?? 0;
  const season = leg.q1SeasonHitAtLine;
  if (season && season.total >= 3) {
    hits += season.hits;
    n += season.total;
  }
  if (n < 3) return null;
  return (hits + 2) / (n + 4);
}

/** min(model p, regressed L10/season at line) when regression sample exists. */
export function tierEffectiveProbability(leg: PickLeg): number {
  const model = leg.modelProbability ?? leg.probability;
  const regressed = regressedHitRateAtLine(leg);
  if (regressed == null) return model;
  return Math.min(model, regressed);
}

function isQ1Market(market: string): boolean {
  return market.startsWith("q1");
}

/** Bookie decimal for EV — Q1 uses take-at; other markets use bookie price or fair. */
export function tierEvPrice(leg: PickLeg, bookie?: string): number | null {
  if (isQ1Market(leg.market)) return leg.takeAt > 1 ? leg.takeAt : null;
  const price =
    bookie != null
      ? legPriceAtBookie(leg, bookie)
      : leg.bestPrice ?? (leg.bookiePrices ? Math.max(...Object.values(leg.bookiePrices)) : null);
  if (price != null && price > 1) return price;
  return leg.takeAt > 1 ? leg.takeAt : null;
}

export function legTierEv(leg: PickLeg, bookie?: string): number | null {
  const price = tierEvPrice(leg, bookie);
  if (price == null || price <= 1) return null;
  const p = tierEffectiveProbability(leg);
  return p * price - 1;
}

function meetsTierThresholds(p: number, ev: number): LegTier {
  const { radiant, diamond, bronze } = LEG_TIER_THRESHOLDS;
  if (p >= radiant.minP && ev >= radiant.minEv) return "radiant";
  if (p >= diamond.minP && ev >= diamond.minEv) return "diamond";
  if (p >= bronze.minP && ev >= bronze.minEv) return "bronze";
  return "none";
}

export function classifyLegTier(
  leg: PickLeg,
  bookie?: string,
  _opts?: { minEdgeFraction?: number }
): LegTier {
  const price = tierEvPrice(leg, bookie);
  const p = tierEffectiveProbability(leg);
  const ev = price != null && price > 1 ? p * price - 1 : null;
  if (ev != null) {
    const fromThresholds = meetsTierThresholds(p, ev);
    if (fromThresholds !== "none") return fromThresholds;
  }
  return "none";
}

export function freezeLegTier(
  leg: PickLeg,
  bookie: string,
  opts?: { minEdgeFraction?: number }
): LegTier {
  return classifyLegTier(leg, bookie, opts);
}