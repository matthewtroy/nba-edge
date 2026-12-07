import type { PickLeg } from "./types.js";
import { edgeFairPrice, edgeFairTakeAt } from "./leg-edge-fair.js";
import { hasValueAtBookie } from "./value-at-bookie.js";
import {
  MAIN_PLAY_HIGH_PROB_P,
  ROUGHIE_LEG_MAX,
} from "./pricing-config.js";
import { legPriceAtBookie, legPriceAtBookieWithCatalog } from "./single-bookie.js";
import type { GamesSgmPreset } from "./games-sgm-presets.js";
import { isSgmMainLine } from "./main-play-eligibility.js";
import { passesFormGuard } from "./form-guard.js";
import { legEdgeDecimal } from "./same-game-sgm-search.js";
import { isQualifyingMainPlayAngleLeg, mainPlayAngleRankKey } from "./main-play-angle-lift.js";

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

function valueAtBookieForSgm(
  leg: PickLeg,
  bookie: string,
  catalog?: PickLeg[]
): boolean {
  if (!passesFormGuard(leg)) return false;
  const price = legPriceAtSgmBookie(leg, bookie, catalog);
  return price != null && price + 1e-9 >= edgeFairTakeAt(leg);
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
  if (price + 1e-9 >= 2) return valueAtBookieForSgm(leg, bookie, catalog);
  return (
    valueAtBookieForSgm(leg, bookie, catalog) ||
    isHighProbSgmLeg(leg, bookie, catalog)
  );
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

/** Value ranking for wide bookie-total bands — favor joint p and tighter totals. */
export function valueSgmComboScore(
  legs: PickLeg[],
  total: number,
  oddsBandMin = 0,
  bookie?: string,
  catalog?: PickLeg[]
): number {
  return sgmAngleValueComboScore(legs, total, bookie ?? legs[0]?.bestBookie ?? "", catalog ?? legs, oddsBandMin);
}

/** Angle strength first, then joint model p × price/fair (not raw % vs fair). */
export function sgmAngleValueComboScore(
  legs: PickLeg[],
  total: number,
  bookie: string,
  catalog: PickLeg[],
  oddsBandMin = 0
): number {
  let angle = 0;
  let p = 1;
  let pv = 1;
  for (const leg of legs) {
    if (isQualifyingMainPlayAngleLeg(leg)) angle += mainPlayAngleRankKey(leg);
    p *= leg.probability;
    const price = legPriceAtSgmBookie(leg, bookie, catalog) ?? 0;
    const fair = edgeFairPrice(leg);
    if (fair > 1 && price > 1) pv *= price / fair;
  }
  const ev = p * pv;
  if (oddsBandMin < 20) return angle * 1e9 + ev * total;
  const anchor = Math.max(oddsBandMin, 1);
  const bandEv =
    total <= anchor ? p * anchor * pv : (p * anchor * anchor * pv) / total;
  return angle * 1e9 + bandEv;
}

/** Per-leg price ceiling for Value-style game SGMs (Cross pool stays 2.50). */
export function valueSgmMaxLegPrice(oddsMin: number, oddsMax: number): number {
  if (oddsMax <= 4) return 2.5;
  if (oddsMax <= 10) return 3.5;
  if (oddsMax <= 20) return 4.5;
  if (oddsMax <= 50) return 6;
  if (oddsMin >= 50) return ROUGHIE_LEG_MAX;
  return 6;
}

function isQ1Market(market: string): boolean {
  return market.startsWith("q1");
}

/** Game-level pool for Value SGMs (no per-bookie price cap; band applied later). */
export function qualifiesValueSgmGamePoolLeg(leg: PickLeg): boolean {
  return (
    leg.starterEligible === true &&
    isSgmMainLine(leg.market, leg.line) &&
    !isQ1Market(leg.market) &&
    passesFormGuard(leg)
  );
}

export function legMeetsValueSgmPriceBand(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[] | undefined,
  maxLegPrice: number,
  minLegPrice = 1.3
): boolean {
  const price = legPriceAtSgmBookie(leg, bookie, catalog);
  return price != null && price + 1e-9 >= minLegPrice && price <= maxLegPrice + 1e-9;
}

/** Value SGM structure @ bookie: main lines + banded price via catalog nearest rung. */
export function qualifiesValueSgmStructureLeg(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[] | undefined,
  maxLegPrice: number,
  minLegPrice = 1.3
): boolean {
  if (!qualifiesValueSgmGamePoolLeg(leg)) return false;
  return legMeetsValueSgmPriceBand(leg, bookie, catalog, maxLegPrice, minLegPrice);
}

/** Rank Value legs for combo DFS — $2+ Value first, then price, then edge. */
function valueStyleRankForSort(leg: PickLeg, bookie: string, catalog: PickLeg[]): number {
  const price = legPriceAtSgmBookie(leg, bookie, catalog) ?? 0;
  if (price + 1e-9 >= 2 && (leg.tags.includes("Value") || hasValueAtBookie(leg, bookie))) {
    return 2;
  }
  if (isQualifyingMainPlayAngleLeg(leg)) return 1;
  return 0;
}

export function sortValueSgmComboPool(
  pool: PickLeg[],
  bookie: string,
  catalog: PickLeg[]
): PickLeg[] {
  return [...pool].sort((a, b) => {
    const tierB = valueStyleRankForSort(b, bookie, catalog);
    const tierA = valueStyleRankForSort(a, bookie, catalog);
    if (tierB !== tierA) return tierB - tierA;
    const angA = isQualifyingMainPlayAngleLeg(a) ? 1 : 0;
    const angB = isQualifyingMainPlayAngleLeg(b) ? 1 : 0;
    if (angB !== angA) return angB - angA;
    if (angA && angB) {
      const lift = mainPlayAngleRankKey(b) - mainPlayAngleRankKey(a);
      if (Math.abs(lift) > 1e-12) return lift;
    }
    const evB = b.probability * (() => {
      const price = legPriceAtSgmBookie(b, bookie, catalog) ?? 0;
      const fair = edgeFairPrice(b);
      return fair > 1 && price > 1 ? price / fair : 1;
    })();
    const evA = a.probability * (() => {
      const price = legPriceAtSgmBookie(a, bookie, catalog) ?? 0;
      const fair = edgeFairPrice(a);
      return fair > 1 && price > 1 ? price / fair : 1;
    })();
    if (Math.abs(evB - evA) > 1e-12) return evB - evA;
    const pa = legPriceAtSgmBookie(a, bookie, catalog) ?? 0;
    const pb = legPriceAtSgmBookie(b, bookie, catalog) ?? 0;
    const va =
      pa + 1e-9 >= 2 && hasValueAtBookie(a, bookie) ? 1 : 0;
    const vb =
      pb + 1e-9 >= 2 && hasValueAtBookie(b, bookie) ? 1 : 0;
    if (vb !== va) return vb - va;
    if (Math.abs(pb - pa) > 1e-9) return pb - pa;
    return legEdgeDecimal(b) - legEdgeDecimal(a);
  });
}