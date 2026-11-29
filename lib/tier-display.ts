import type { CardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";

export type TierAccent = LegTier | CardTier;

export function legTierForDisplay(leg: { legTier?: LegTier }, bookie?: string): LegTier | null {
  if (leg.legTier) return leg.legTier;
  if (!bookie) return null;
  return null;
}

export function tierStripStyle(tier: TierAccent): { background: string; boxShadow?: string } {
  switch (tier) {
    case "radiant":
      return {
        background: "linear-gradient(180deg, #fff7cc 0%, #ffe08a 45%, #f5c451 100%)",
        boxShadow: "0 0 16px rgba(255, 235, 160, 0.45)",
      };
    case "diamond":
      return {
        background: "linear-gradient(180deg, #d8f1ff 0%, #8ecfff 55%, #4da8ff 100%)",
      };
    case "gold":
      return {
        background: "linear-gradient(180deg, #ffe9c4 0%, #e8a84a 55%, #c17a1a 100%)",
      };
    case "bronze":
      return {
        background: "linear-gradient(180deg, #f0dcc8 0%, #c9956e 55%, #8b5a35 100%)",
      };
    default:
      return { background: "transparent" };
  }
}

export function tierHeaderBorderClass(tier: CardTier | null | undefined): string {
  if (!tier) return "";
  switch (tier) {
    case "radiant":
      return "border-l-[3px] border-l-[#ffe08a] shadow-[0_0_16px_rgba(255,235,160,0.18)]";
    case "diamond":
      return "border-l-[3px] border-l-[#6bb8ff]";
    case "gold":
      return "border-l-[3px] border-l-[#d4a034]";
    case "bronze":
      return "border-l-[3px] border-l-[#b8855c]";
    default:
      return "";
  }
}