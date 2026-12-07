import type { PickLeg } from "./types.js";
import { siblingRungs } from "./leg-rungs.js";
import type { CatalogMarketIndex } from "./catalog-index.js";
import { asBookieLeg, legMeetsBookieEdge } from "./bookie-edge-pool.js";
import { legPriceAtBookie } from "./single-bookie.js";
import {
  passesBuilderRungGates,
  type BuilderRungContext,
} from "./playbook/builder-rung-gates.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { PLAYBOOK_OFFICIAL_PRICE_MIN } from "./playbook-official-eligibility.js";
import { edgeFairPrice } from "./leg-edge-fair.js";

export function pickBestPicksRungAtBookie(
  seed: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex | undefined,
  ctx: BuilderRungContext
): PickLeg | null {
  const rungs = siblingRungs(catalog, seed);
  const priced: PickLeg[] = [];
  for (const rung of rungs) {
    const atBookie = asBookieLeg(rung, bookie, catalog, index);
    if (!atBookie) continue;
    const price = legPriceAtBookie(atBookie, bookie);
    if (price == null || price + 1e-9 < PLAYBOOK_OFFICIAL_PRICE_MIN) continue;
    if (
      !legMeetsBookieEdge(atBookie, bookie) &&
      !isQualifyingMainPlayAngleLeg(atBookie)
    ) {
      continue;
    }
    priced.push(atBookie);
  }
  if (!priced.length) return null;
  priced.sort((a, b) => {
    const edgeA =
      (legPriceAtBookie(a, bookie) ?? 0) / Math.max(edgeFairPrice(a), 1.01);
    const edgeB =
      (legPriceAtBookie(b, bookie) ?? 0) / Math.max(edgeFairPrice(b), 1.01);
    if (Math.abs(edgeB - edgeA) > 1e-9) return edgeB - edgeA;
    return b.line - a.line;
  });
  for (const leg of priced) {
    if (isQualifyingMainPlayAngleLeg(leg) && !passesBuilderRungGates(leg, bookie, ctx)) {
      continue;
    }
    return leg;
  }
  return priced[0] ?? null;
}

/** One displayed pick per player+market at my bookie (best gated rung). */
export function dedupePicksTabBestRungPerMarket(
  eligible: PickLeg[],
  catalog: PickLeg[],
  myBookie: string,
  ctx: BuilderRungContext,
  index?: CatalogMarketIndex
): PickLeg[] {
  const byKey = new Map<string, PickLeg>();
  for (const leg of eligible) {
    const key = `${leg.playerId}|${leg.market}`;
    const best =
      pickBestPicksRungAtBookie(leg, myBookie, catalog, index, ctx) ?? leg;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, best);
      continue;
    }
    const score = (l: PickLeg) =>
      (legPriceAtBookie(l, myBookie) ?? 0) / Math.max(edgeFairPrice(l), 1.01);
    if (score(best) > score(prev)) byKey.set(key, best);
  }
  return [...byKey.values()];
}