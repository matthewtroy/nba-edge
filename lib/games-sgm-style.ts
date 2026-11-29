import type { PickLeg } from "./types.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { hasValueAtBookie } from "./value-at-bookie.js";
import { MAIN_PLAY_HIGH_PROB_P } from "./pricing-config.js";
import { legPriceAtBookie, legPriceAtBookieWithCatalog } from "./single-bookie.js";
import type { GamesSgmPreset } from "./games-sgm-presets.js";

export type GamesSgmStyle = "value" | "highProbability";

export const GAMES_SGM_STYLE_LABELS: Record<GamesSgmStyle, string> = {
  value: "Value",
  highProbability: "High probability",
};

export interface SgmStyleBandRules {
  minLegs: number;
  maxLegs: number;
  /** Max legs priced under $2.00 at the card bookie. */
  maxUnderTwo: number;
}

export function sgmStyleBandRules(
  preset: Pick<GamesSgmPreset, "label">,
  style: GamesSgmStyle
): SgmStyleBandRules {
  if (style === "highProbability") {
    return { minLegs: 2, maxLegs: 8, maxUnderTwo: 8 };
  }
  switch (preset.label) {
    case "1.5–4":
      return { minLegs: 2, maxLegs: 2, maxUnderTwo: 2 };
    case "3–6":
      return { minLegs: 3, maxLegs: 3, maxUnderTwo: 2 };
    case "4–10":
    case "10–20":
    case "20–50":
      return { minLegs: 3, maxLegs: 4, maxUnderTwo: 1 };
    case "50+":
      return { minLegs: 3, maxLegs: 5, maxUnderTwo: 1 };
    default:
      return { minLegs: 2, maxLegs: 6, maxUnderTwo: 6 };
  }
}

export function legPriceAtSgmBookie(
  leg: PickLeg,
  bookie: string,
  catalog?: PickLeg[]
): number | undefined {
  if (catalog?.length) return legPriceAtBookieWithCatalog(leg, bookie, catalog);
  return legPriceAtBookie(leg, bookie);
}

function hasCheckNews(leg: PickLeg): boolean {
  return leg.tags.includes("Check news");
}

/** High-probability SGM leg: HP tag/threshold and bookie price ≥ edge fair. */
export function isHighProbSgmLeg(
  leg: PickLeg,
  bookie: string,
  catalog?: PickLeg[]
): boolean {
  if (hasCheckNews(leg)) return false;
  const price = legPriceAtSgmBookie(leg, bookie, catalog);
  if (price == null || price <= 0) return false;
  const edgeFair = edgeFairPrice(leg);
  const high =
    leg.probability >= MAIN_PLAY_HIGH_PROB_P ||
    leg.tags.includes("High probability");
  return high && price + 1e-9 >= edgeFair;
}

/** Value-style leg: $2+ must be Value; under $2 may be Value or high-prob @ fair. */
export function qualifiesValueStyleSgmLeg(
  leg: PickLeg,
  bookie: string,
  catalog?: PickLeg[]
): boolean {
  if (hasCheckNews(leg)) return false;
  const price = legPriceAtSgmBookie(leg, bookie, catalog);
  if (price == null || price <= 0) return false;
  if (price + 1e-9 >= 2) return hasValueAtBookie(leg, bookie);
  return hasValueAtBookie(leg, bookie) || isHighProbSgmLeg(leg, bookie, catalog);
}

export function qualifiesStyleSgmLeg(
  leg: PickLeg,
  bookie: string,
  style: GamesSgmStyle,
  catalog?: PickLeg[]
): boolean {
  return style === "highProbability"
    ? isHighProbSgmLeg(leg, bookie, catalog)
    : qualifiesValueStyleSgmLeg(leg, bookie, catalog);
}

export function countLegsUnderPrice(
  legs: PickLeg[],
  bookie: string,
  catalog: PickLeg[],
  threshold: number
): number {
  let n = 0;
  for (const leg of legs) {
    const p = legPriceAtSgmBookie(leg, bookie, catalog);
    if (p != null && p + 1e-9 < threshold) n += 1;
  }
  return n;
}

export function comboMeetsUnderTwoCap(
  legs: PickLeg[],
  bookie: string,
  catalog: PickLeg[],
  maxUnderTwo: number
): boolean {
  return countLegsUnderPrice(legs, bookie, catalog, 2) <= maxUnderTwo;
}

export function combinedModelEv(legs: PickLeg[], total: number): number {
  const p = legs.reduce((acc, l) => acc * l.probability, 1);
  return p * total;
}