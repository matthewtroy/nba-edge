import type { PickLeg } from "./types.js";
import { passesFormGuard } from "./form-guard.js";
import { legHasSupportiveReason } from "./picks-supportive-filter.js";
import { MAIN_PLAY_HIGH_PROB_P } from "./pricing-config.js";
import { asBookieLeg } from "./bookie-edge-pool.js";
import { publishedLegMeetsMinFair } from "./card-published-price-floor.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { isSgmMainLine } from "./main-play-eligibility.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { playbookOfficialLegMeetsEdge } from "./playbook-official-eligibility.js";
import {
  builderLegHasMyBookiePrice,
  qualifiesCardBuilderLeg,
} from "./builder-leg-eligibility.js";
import {
  buildContingentLegIndex,
  contingentBlendedMeetsCardPrice,
} from "./contingent-card-build.js";
import type { CatalogMarketIndex } from "./catalog-index.js";
import {
  getAngleFirstContext,
  qualifiesOfficialAngleLeg,
} from "./angle-first-official.js";
import { angleFirstOfficialEnabled } from "./angle-first-config.js";
import { legPassesNearLineCardRungLimit } from "./playbook/near-line-card-rung-limits.js";

export function crossGameLegIsHighProb(leg: PickLeg): boolean {
  return leg.probability >= MAIN_PLAY_HIGH_PROB_P || leg.tags.includes("High probability");
}

export function crossGameStructuralLeg(leg: PickLeg): boolean {
  if (!passesFormGuard(leg)) return false;
  if (leg.market.startsWith("q1")) return false;
  if (!isSgmMainLine(leg.market, leg.line)) return false;
  if (leg.tags.includes("Check news")) return false;
  if (leg.questionableUsageBlocked === true) return false;
  if (!legHasSupportiveReason(leg)) return false;
  if (!crossGameLegIsHighProb(leg)) return false;
  if (angleFirstOfficialEnabled()) {
    const ctx = getAngleFirstContext();
    if (ctx && !qualifiesOfficialAngleLeg(leg, ctx)) return false;
  }
  return true;
}

/** Bookie offers a cross-game leg (structural + priced ≥ fair); used for slate game coverage counts. */
export function crossGameHasBookieCoverage(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex
): boolean {
  if (!crossGameStructuralLeg(leg)) return false;
  const contingent = buildContingentLegIndex(getAngleFirstContext());
  const contMeta = contingent.get(leg.id);
  const contingentOk =
    contMeta?.meetsBuilder && contingentBlendedMeetsCardPrice(leg, bookie, contMeta);
  if (playbookPlayFromLeg(leg)) {
    if (!qualifiesCardBuilderLeg(leg, bookie) && !contingentOk) return false;
  } else if (!builderLegHasMyBookiePrice(leg, bookie) && !contingentOk) {
    return false;
  }
  const priced = asBookieLeg(leg, bookie, catalog, index);
  if (!priced) return false;
  if (!legPassesNearLineCardRungLimit(priced, "boosterCrossSgm", bookie, catalog, index)) {
    return false;
  }
  const fairRef = priced.id !== leg.id ? priced : leg;
  if (contingentOk && contMeta) {
    const price = priced.bestPrice ?? legPriceAtBookie(priced, bookie) ?? 0;
    return publishedLegMeetsMinFair(price, contMeta.blendedFair);
  }
  if (playbookPlayFromLeg(leg)) {
    return playbookOfficialLegMeetsEdge(priced, bookie);
  }
  const price = priced.bestPrice ?? 0;
  const fair = edgeFairPrice(fairRef);
  return publishedLegMeetsMinFair(price, fair);
}

/** Cross-Game SGM leg: high prob, priced ≥ fair at bookie, supportive reason, no Check news. */
export function qualifiesCrossGameSgmLeg(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index?: CatalogMarketIndex,
  _priced?: PickLeg | null
): boolean {
  if (!crossGameStructuralLeg(leg)) return false;
  return crossGameHasBookieCoverage(leg, bookie, catalog, index);
}

export function priceCrossGameLegAtBookie(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): PickLeg | null {
  if (!qualifiesCrossGameSgmLeg(leg, bookie, catalog, index)) return null;
  return asBookieLeg(leg, bookie, catalog, index);
}