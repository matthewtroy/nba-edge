import type { PickLeg } from "./types.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { legPriceAtBookieWithCatalog } from "./single-bookie.js";
import { legHasNegativeRoleRisk } from "./role-risk.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import {
  MAIN_PLAY_VALUE_FILL_MIN_P,
  qualifiesMainPlayEvValueFill,
} from "./main-play-ev-value-fill.js";
import { PLAYBOOK_OFFICIAL_PRICE_MIN, PLAYBOOK_OFFICIAL_PRICE_MAX } from "./playbook-official-eligibility.js";
import {
  isMainPlayCoreMarket,
  isSgmMainLine,
} from "./main-play-eligibility.js";
import { isMainPlayStatLine } from "./starter-eligibility.js";
import { cappedStarterProductionOk } from "./capped-starter-minutes.js";
import { passesFormGuard } from "./form-guard.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import { multiHasClash } from "./clash.js";

function sgmMainPlayStructuralOk(leg: PickLeg): boolean {
  return (
    (leg.starterEligible === true || cappedStarterProductionOk(leg)) &&
    isMainPlayStatLine(leg.market, leg.line) &&
    isMainPlayCoreMarket(leg.market) &&
    !leg.tags.includes("Check news") &&
    !legHasNegativeRoleRisk(leg) &&
    leg.questionableUsageBlocked !== true
  );
}

function sgmQualifiesEvValueFill(leg: PickLeg, bookie?: string): boolean {
  if (isQualifyingMainPlayAngleLeg(leg)) return false;
  if (leg.tags?.includes("Check news")) return false;
  if (!isMainPlayCoreMarket(leg.market)) return false;
  if (!sgmMainPlayStructuralOk(leg)) return false;
  const price = bookie
    ? legPriceAtBookieWithCatalog(leg, bookie, [leg])
    : leg.bestPrice;
  if (price == null) return false;
  if (price + 1e-9 < PLAYBOOK_OFFICIAL_PRICE_MIN || price > PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9) {
    return false;
  }
  if (leg.probability + 1e-12 < MAIN_PLAY_VALUE_FILL_MIN_P) return false;
  const fair = edgeFairPrice(leg);
  if (!(fair > 1) || price + 1e-9 < fair) return false;
  return true;
}

export function sgmLegHasAngleOrValueFill(leg: PickLeg, bookie?: string): boolean {
  if (isQualifyingMainPlayAngleLeg(leg)) return true;
  if (qualifiesMainPlayEvValueFill(leg, bookie)) return true;
  if (sgmQualifiesEvValueFill(leg, bookie)) return true;
  if ((leg.tags ?? []).includes(R1_RATE_TAG)) return true;
  if (playbookPlayFromLeg(leg)) return true;
  return false;
}

export function qualifiesSgmMainPlayRulesLeg(
  leg: PickLeg,
  bookie: string,
  catalog?: PickLeg[]
): boolean {
  if (!isSgmMainLine(leg.market, leg.line)) return false;
  if (!passesFormGuard(leg)) return false;
  if (!sgmMainPlayStructuralOk(leg)) return false;
  if (leg.questionableUsageBlocked === true) return false;
  if (legHasNegativeRoleRisk(leg)) return false;
  if (!sgmLegHasAngleOrValueFill(leg, bookie)) return false;
  const price =
    (catalog?.length
      ? legPriceAtBookieWithCatalog(leg, bookie, catalog)
      : legPriceAtBookieWithCatalog(leg, bookie, [leg])) ?? leg.bestPrice;
  if (price == null || price <= 1) return false;
  const fair = edgeFairPrice(leg);
  if (!(fair > 1) || price + 1e-9 < fair) return false;
  return true;
}

export function sgmComboHasUsageClash(legs: PickLeg[]): boolean {
  return multiHasClash(legs);
}