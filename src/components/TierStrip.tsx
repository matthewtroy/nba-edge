import { classifyLegTier, normalizeLegTier } from "@lib/leg-tier";
import type { PickLeg } from "@lib/types";

export function resolveLegTier(leg: PickLeg, bookie?: string) {
  if (leg.legTier) return normalizeLegTier(leg.legTier);
  const tierBookie = bookie || leg.bestBookie || undefined;
  return classifyLegTier(leg, tierBookie);
}