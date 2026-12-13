import type { PickLeg } from "../types.js";
import { siblingRungs } from "../leg-rungs.js";
import { asBookieLeg } from "../bookie-edge-pool.js";
import type { CatalogMarketIndex } from "../catalog-index.js";
import { legPriceAtBookie } from "../single-bookie.js";
import { PLAYBOOK_OFFICIAL_PRICE_MIN } from "../playbook-official-eligibility.js";
import { edgeFairPrice } from "../leg-edge-fair.js";

export const NEAR_LINE_CARD_RUNG_LIMITS = {
  mainLineMedianPrice: 1.9,
  mainPlayDoubleUp: {
    maxDistance: 0,
    plusOneBand: { minPrice: 1.6, maxPrice: 2.4, maxDistance: 1 },
  },
  boosterCrossSgm: { maxDistance: 1 },
  longshotPerGameSgm: {
    deepRungMinDistance: 3,
    deepRungMinCalibratedEdge: 0.15,
  },
} as const;

export type NearLineCardRungPolicy =
  | "mainPlayDoubleUp"
  | "boosterCrossSgm"
  | "longshotPerGameSgm";

function pricedRungIndices(
  rungs: PickLeg[],
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex
): number[] {
  const out: number[] = [];
  for (let i = 0; i < rungs.length; i++) {
    const at = asBookieLeg(rungs[i]!, bookie, catalog, index) ?? rungs[i]!;
    const price = legPriceAtBookie(at, bookie);
    if (price != null && price + 1e-9 >= PLAYBOOK_OFFICIAL_PRICE_MIN) out.push(i);
  }
  return out;
}

function priceAtRungIndex(
  rungs: PickLeg[],
  idx: number,
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex
): number | null {
  const at = asBookieLeg(rungs[idx]!, bookie, catalog, index) ?? rungs[idx]!;
  return legPriceAtBookie(at, bookie) ?? null;
}

export function mainLineRungIndex(
  rungs: PickLeg[],
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex
): number | null {
  const priced = pricedRungIndices(rungs, bookie, catalog, index);
  if (!priced.length) return null;
  const target = NEAR_LINE_CARD_RUNG_LIMITS.mainLineMedianPrice;
  let mainIdx = priced[0]!;
  let bestGap = Infinity;
  for (const i of priced) {
    const price = priceAtRungIndex(rungs, i, bookie, catalog, index);
    if (price == null) continue;
    const gap = Math.abs(price - target);
    if (
      gap + 1e-9 < bestGap ||
      (Math.abs(gap - bestGap) < 1e-9 && rungs[i]!.line < rungs[mainIdx]!.line)
    ) {
      bestGap = gap;
      mainIdx = i;
    }
  }
  return mainIdx;
}

export function rungDistanceFromMainLine(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex
): number | null {
  const rungs = siblingRungs(catalog, leg);
  const mainIdx = mainLineRungIndex(rungs, bookie, catalog, index);
  if (mainIdx == null) return null;
  const legIdx = rungs.findIndex((r) => r.id === leg.id);
  if (legIdx < 0) return null;
  return legIdx - mainIdx;
}

export type CalibratedLegEdgeFn = (leg: PickLeg, bookie: string) => number;

export function calibratedPriceEdgeFraction(leg: PickLeg, bookie: string): number {
  const price = legPriceAtBookie(leg, bookie);
  if (price == null || price <= 1) return -1;
  const fair = edgeFairPrice(leg);
  if (fair <= 1) return -1;
  return price / fair - 1;
}

export function legPassesNearLineCardRungLimit(
  leg: PickLeg,
  policy: NearLineCardRungPolicy,
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex,
  calibratedEdge: CalibratedLegEdgeFn = calibratedPriceEdgeFraction
): boolean {
  const dist = rungDistanceFromMainLine(leg, bookie, catalog, index);
  if (dist == null) return true;

  if (policy === "mainPlayDoubleUp") {
    const cfg = NEAR_LINE_CARD_RUNG_LIMITS.mainPlayDoubleUp;
    if (dist <= cfg.maxDistance) return true;
    if (dist <= cfg.plusOneBand.maxDistance) {
      const price = legPriceAtBookie(leg, bookie);
      if (price == null) return false;
      return (
        price + 1e-9 >= cfg.plusOneBand.minPrice &&
        price <= cfg.plusOneBand.maxPrice + 1e-9
      );
    }
    return false;
  }

  if (policy === "boosterCrossSgm") {
    return dist <= NEAR_LINE_CARD_RUNG_LIMITS.boosterCrossSgm.maxDistance;
  }

  const deep = NEAR_LINE_CARD_RUNG_LIMITS.longshotPerGameSgm;
  if (dist >= deep.deepRungMinDistance) {
    return calibratedEdge(leg, bookie) + 1e-9 >= deep.deepRungMinCalibratedEdge;
  }
  return true;
}