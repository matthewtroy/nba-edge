import type { PickLeg } from "./types.js";
import {
  type LegTier,
  LEG_TIER_LABEL,
  LEG_TIER_POINTS,
  TIER_RANK,
  freezeLegTier,
} from "./leg-tier.js";

export type CardTier = Exclude<LegTier, "none">;

export const CARD_TIER_LABEL: Record<CardTier, string> = {
  radiant: LEG_TIER_LABEL.radiant,
  diamond: LEG_TIER_LABEL.diamond,
  gold: LEG_TIER_LABEL.gold,
  bronze: LEG_TIER_LABEL.bronze,
};

const POINTS_TO_CARD: Record<number, CardTier> = {
  1: "bronze",
  2: "gold",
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
  const scored = tiers.filter((t) => t !== "none");
  if (!scored.length) return null;
  const sum = scored.reduce((acc, t) => acc + LEG_TIER_POINTS[t], 0);
  const avg = sum / scored.length;
  const points = roundTierAverage(avg);
  return POINTS_TO_CARD[Math.min(4, Math.max(1, points))] ?? "bronze";
}

export function cardTierForLegs(
  legs: PickLeg[],
  bookie: string,
  tierByLegId?: Map<string, LegTier>
): CardTier | null {
  const tiers = legs.map((leg) => tierByLegId?.get(leg.id) ?? freezeLegTier(leg, bookie));
  return cardTierFromLegTiers(tiers);
}

export function compareCardTiers(a: CardTier | null | undefined, b: CardTier | null | undefined): number {
  const ra = a ? TIER_RANK[a] : 0;
  const rb = b ? TIER_RANK[b] : 0;
  return rb - ra;
}