import { tierStripStyle, type TierAccent } from "@lib/tier-display";
import { classifyLegTier } from "@lib/leg-tier";
import type { CardTier } from "@lib/card-tier";
import type { PickLeg } from "@lib/types";

export function resolveLegTier(leg: PickLeg, bookie?: string) {
  if (leg.legTier) return leg.legTier;
  const tierBookie = bookie || leg.bestBookie || undefined;
  return classifyLegTier(leg, tierBookie);
}

export function TierStrip({
  tier,
  className = "",
}: {
  tier: TierAccent | null | undefined;
  className?: string;
}) {
  if (!tier || tier === "none") return null;
  const style = tierStripStyle(tier);
  return (
    <span
      data-testid="tier-strip"
      data-tier={tier}
      className={`tier-strip pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] rounded-l ${className}`}
      style={{
        background: style.background,
        ...(style.boxShadow ? { boxShadow: style.boxShadow } : {}),
      }}
      aria-hidden
    />
  );
}

export function CardTierStrip({ tier }: { tier: CardTier | null | undefined }) {
  return <TierStrip tier={tier} />;
}