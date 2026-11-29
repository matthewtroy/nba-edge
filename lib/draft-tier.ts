import { cardTierForLegs } from "./card-tier.js";
import { classifyLegTier, normalizeLegTier, type LegTier } from "./leg-tier.js";
import type { MultiBet, PickLeg } from "./types.js";

function tierBookieForLeg(leg: PickLeg): string {
  return leg.bestBookie ?? "";
}

export function draftLegTier(leg: PickLeg): LegTier {
  return classifyLegTier(leg, tierBookieForLeg(leg) || undefined);
}

/** Draft slate JSON only — official publish still freezes tiers on the card. */
export function attachDraftTiersToPicks(picks: PickLeg[]): PickLeg[] {
  return picks.map((leg) => {
    const legTier = draftLegTier(leg);
    return legTier === "none" ? leg : { ...leg, legTier };
  });
}

export function attachDraftTiersToMultis(
  multis: MultiBet[],
  picksById: Map<string, PickLeg>
): MultiBet[] {
  const tierByLegId = new Map<string, LegTier>();
  for (const leg of picksById.values()) {
    if (leg.legTier) tierByLegId.set(leg.id, normalizeLegTier(leg.legTier));
  }
  return multis.map((multi) => {
    const legs = multi.legs
      .map((id) => picksById.get(id))
      .filter((l): l is PickLeg => l != null);
    const bookie = multi.bestBookie ?? legs[0]?.bestBookie ?? "";
    const cardTier = cardTierForLegs(legs, bookie, tierByLegId) ?? undefined;
    return cardTier ? { ...multi, cardTier } : multi;
  });
}