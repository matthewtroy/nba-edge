import type { PickLeg } from "./types.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { computeLegStrength } from "./leg-strength.js";

export type LegTier = "radiant" | "diamond" | "bronze" | "none";

/** Published snapshots may still carry legacy `gold` or `silver`. */
export type StoredLegTier = LegTier | "gold" | "silver";

export function normalizeLegTier(tier: StoredLegTier | undefined | null): LegTier {
  if (!tier || tier === "none") return "none";
  if (tier === "gold" || tier === "silver") return "bronze";
  return tier;
}

/** Strength + price gates shared by live classify and publish freeze. */
export const LEG_TIER_STRENGTH_THRESHOLDS = {
  bronzeMinStrength: 28,
  diamondMinStrength: 46,
  radiantMinStrength: 58,
  diamondHighStrength: 58,
  priceAboveFairFraction: 0.08,
  radiantMinModelP: 0.45,
  longshotPriceCap: 5,
  /** Builder inclusion: price ≥ fair × (1 + this); −0.05 allows 5% under fair. */
  cardMinPriceVsFair: -0.05,
} as const;

/** @deprecated EV thresholds removed from tiering; kept for compat readers only. */
export const LEG_TIER_THRESHOLDS = {
  radiant: { minP: LEG_TIER_STRENGTH_THRESHOLDS.radiantMinModelP, minEv: 0.1 },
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

export function legAngleStrengthScore(leg: PickLeg): number {
  const raw = leg.signals?.context?.angleStrength;
  const n = raw != null ? Number(raw) : NaN;
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function legHasWeakAbsence(leg: PickLeg): boolean {
  if (leg.tags.includes("strength:weak")) return true;
  const wr = leg.signals?.context?.weakReason;
  return typeof wr === "string" && wr.trim().length > 0;
}

export type ClassifyLegTierOpts = {
  minEdgeFraction?: number;
  strengthScore?: number;
};

function priceEdgeFraction(price: number, fair: number): number {
  if (price <= 1 || fair <= 1) return -1;
  return price / fair - 1;
}

function rawTierFromStrengthPrice(input: {
  strength: number;
  priceEdge: number;
  modelP: number;
}): LegTier {
  const t = LEG_TIER_STRENGTH_THRESHOLDS;
  const atFair = input.priceEdge >= -1e-9;
  const atFairPlus =
    input.priceEdge + 1e-9 >= t.priceAboveFairFraction;

  if (
    input.strength >= t.radiantMinStrength &&
    atFairPlus &&
    input.modelP + 1e-9 >= t.radiantMinModelP
  ) {
    return "radiant";
  }
  if (
    (input.strength >= t.diamondMinStrength && atFairPlus) ||
    (input.strength >= t.diamondHighStrength && atFair)
  ) {
    return "diamond";
  }
  if (input.strength >= t.bronzeMinStrength && atFair) {
    return "bronze";
  }
  return "none";
}

function capTierForLongshotPrice(tier: LegTier, price: number): LegTier {
  if (tier === "none") return "none";
  if (price > LEG_TIER_STRENGTH_THRESHOLDS.longshotPriceCap + 1e-9) {
    return "bronze";
  }
  return tier;
}

export function classifyLegTierLegacyEv(leg: PickLeg, bookie?: string): LegTier {
  const price = tierEvPrice(leg, bookie);
  const p = tierEffectiveProbability(leg);
  if (price == null || price <= 1) return "none";
  const ev = p * price - 1;
  const { radiant, diamond, bronze } = LEG_TIER_THRESHOLDS;
  if (p >= radiant.minP && ev >= radiant.minEv) return "radiant";
  if (p >= diamond.minP && ev >= diamond.minEv) return "diamond";
  if (p >= bronze.minP && ev >= bronze.minEv) return "bronze";
  return "none";
}

function resolveLegStrengthScore(leg: PickLeg, opts?: ClassifyLegTierOpts): number {
  if (opts?.strengthScore != null) return opts.strengthScore;
  return computeLegStrength({ leg }).score;
}

export function classifyLegTier(
  leg: PickLeg,
  bookie?: string,
  opts?: ClassifyLegTierOpts
): LegTier {
  if (!playbookPlayFromLeg(leg)) return "none";
  const strength = resolveLegStrengthScore(leg, opts);
  if (legHasWeakAbsence(leg)) return "none";
  if (strength < LEG_TIER_STRENGTH_THRESHOLDS.bronzeMinStrength) return "none";

  const price = tierEvPrice(leg, bookie);
  if (price == null || price <= 1) return "none";

  const fair = edgeFairPrice(leg);
  if (price + 1e-9 < fair) return "none";

  const edge = priceEdgeFraction(price, fair);
  const modelP = leg.modelProbability ?? leg.probability;
  const raw = rawTierFromStrengthPrice({ strength, priceEdge: edge, modelP });
  return capTierForLongshotPrice(raw, price);
}

export function legTierExplanationLine(
  tier: LegTier,
  leg: PickLeg,
  bookie?: string
): string | null {
  if (tier === "none") return null;
  const price = tierEvPrice(leg, bookie);
  const fair = edgeFairPrice(leg);
  const edgePct =
    price != null && price > 1 && fair > 1
      ? Math.round((price / fair - 1) * 1000) / 10
      : null;
  const label = LEG_TIER_LABEL[tier];
  if (tier === "radiant") {
    return `${label}: top-tier angle with ${edgePct != null ? `${edgePct}%` : "8%+"} vs fair and solid model probability.`;
  }
  if (tier === "diamond") {
    return `${label}: strong playbook angle${edgePct != null ? ` · price ${edgePct}% vs fair` : " · price at or above fair"}.`;
  }
  return `${label}: qualifying playbook angle with price at or above fair.`;
}

/** Builder gates on legacy slates: EV tiers when no playbook tag. */
export function classifyLegTierForBuilder(leg: PickLeg, bookie?: string): LegTier {
  if (!playbookPlayFromLeg(leg)) return classifyLegTierLegacyEv(leg, bookie);
  return classifyLegTier(leg, bookie);
}

export function freezeLegTier(
  leg: PickLeg,
  bookie: string,
  opts?: ClassifyLegTierOpts
): LegTier {
  return classifyLegTier(leg, bookie, opts);
}