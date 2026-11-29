import type { CardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";
import { tierCardShellClass } from "./tier-materials.js";

export type TierAccent = LegTier | CardTier;

export function legTierForDisplay(leg: { legTier?: LegTier }, bookie?: string): LegTier | null {
  if (leg.legTier) return leg.legTier;
  if (!bookie) return null;
  return null;
}

/** @deprecated Left-edge strips removed; retained for type compat only. */
export function tierStripStyle(_tier: TierAccent): { background: string; boxShadow?: string } {
  return { background: "transparent" };
}

/** @deprecated Use tierCardShellClass from tier-materials. */
export function tierHeaderBorderClass(tier: CardTier | null | undefined): string {
  return tierCardShellClass(tier);
}