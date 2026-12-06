import type { PickLeg } from "./types.js";
import {
  type LegTier,
  LEG_TIER_LABEL,
  LEG_TIER_POINTS,
  TIER_RANK,
  classifyLegTierForBuilder,
  normalizeLegTier,
} from "./leg-tier.js";

export type CardTier = Exclude<LegTier, "none">;

/** Published card tiers may still carry legacy `gold` or `silver`. */
export type StoredCardTier = CardTier | "gold" | "silver";

export function normalizeCardTier(tier: StoredCardTier | null | undefined): CardTier | null {
  if (!tier) return null;
  if (tier === "gold" || tier === "silver") return "bronze";
  return tier;
}

export const CARD_TIER_LABEL: Record<CardTier, string> = {
  radiant: LEG_TIER_LABEL.radiant,
  diamond: LEG_TIER_LABEL.diamond,
  bronze: LEG_TIER_LABEL.bronze,
};

const POINTS_TO_CARD: Record<number, CardTier> = {
  2: "bronze",
  3: "diamond",
  4: "radiant",
};

/** Round to nearest integer; halves tie down (2.5 → 2). */
export function roundTierAverage(avg: number): number {
  const floored = Math.floor(avg);
  const frac = avg - floored;
  if (Math.abs(frac - 0.5) < 1e-9) return floored;
  return Math.round(avg);
}

export function cardTierFromLegTiers(tiers: LegTier[]): CardTier | null {
  if (!tiers.length) return null;
  const sum = tiers.reduce((acc, t) => acc + LEG_TIER_POINTS[t], 0);
  const avg = sum / tiers.length;
  const points = roundTierAverage(avg);
  if (points < 2) return null;
  return POINTS_TO_CARD[Math.min(4, points)] ?? null;
}

/** Card border/glow: min leg tier when all legs tiered; neutral when any leg is untiered. */
export function cardShellTierFromLegTiers(tiers: LegTier[]): CardTier | null {
  if (!tiers.length) return null;
  if (tiers.some((t) => t === "none")) return null;
  let minRank = Infinity;
  let minTier: CardTier | null = null;
  for (const t of tiers) {
    const rank = TIER_RANK[t];
    if (rank < minRank) {
      minRank = rank;
      minTier = t as CardTier;
    }
  }
  return minTier;
}

export function cardTierForLegs(
  legs: PickLeg[],
  bookie: string,
  tierByLegId?: Map<string, LegTier>
): CardTier | null {
  const tiers = legs.map(
    (leg) => tierByLegId?.get(leg.id) ?? classifyLegTierForBuilder(leg, bookie)
  );
  return cardTierFromLegTiers(tiers);
}

export function cardShellTierForLegs(
  legs: PickLeg[],
  bookie: string,
  tierByLegId?: Map<string, LegTier>
): CardTier | null {
  const tiers = legs.map((leg) => {
    const fromMap = tierByLegId?.get(leg.id);
    if (fromMap !== undefined) return fromMap;
    if (leg.legTier) return normalizeLegTier(leg.legTier);
    return classifyLegTierForBuilder(leg, bookie);
  });
  return cardShellTierFromLegTiers(tiers);
}

export function compareCardTiers(a: CardTier | null | undefined, b: CardTier | null | undefined): number {
  const ra = a ? TIER_RANK[a] : 0;
  const rb = b ? TIER_RANK[b] : 0;
  return rb - ra;
}