import type { PickLeg } from "./types.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { legPriceAtBookie } from "./single-bookie.js";
import {
  isMainPlayCoreMarket,
  mainPlayStructuralOk,
} from "./main-play-eligibility.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { PLAYBOOK_OFFICIAL_PRICE_MIN, PLAYBOOK_OFFICIAL_PRICE_MAX } from "./playbook-official-eligibility.js";
import { publishedLegMeetsMinFair } from "./card-published-price-floor.js";
import { legEligibleForPublishedValue } from "./l10-band-clamp.js";

export const MAIN_PLAY_VALUE_FILL_MIN_P = 0.5;
export const DOUBLE_UP_VALUE_FILL_MIN_P = 0.55;
export const DOUBLE_UP_VALUE_FILL_MIN = 1.7;
export const DOUBLE_UP_VALUE_FILL_MAX = 2.5;

export function mainPlayEvValueRank(leg: PickLeg, bookie?: string): number {
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  const fair = edgeFairPrice(leg);
  if (price == null || !(price > 1) || !(fair > 1)) return 0;
  return leg.probability * (price / fair);
}

/** +EV stat-line filler when fewer than 3 angle teams qualify for Main Play. */
export function qualifiesMainPlayEvValueFill(leg: PickLeg, bookie?: string): boolean {
  if (!legEligibleForPublishedValue(leg)) return false;
  if (isQualifyingMainPlayAngleLeg(leg)) return false;
  if (leg.tags?.includes("Check news")) return false;
  if (!isMainPlayCoreMarket(leg.market)) return false;
  if (!mainPlayStructuralOk(leg)) return false;
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  if (price == null) return false;
  if (price + 1e-9 < PLAYBOOK_OFFICIAL_PRICE_MIN || price > PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9) {
    return false;
  }
  if (leg.probability + 1e-12 < MAIN_PLAY_VALUE_FILL_MIN_P) return false;
  const fair = edgeFairPrice(leg);
  if (!(fair > 1) || !publishedLegMeetsMinFair(price, fair)) return false;
  return true;
}

export function qualifiesDoubleUpEvValueFill(leg: PickLeg, bookie?: string): boolean {
  if (!legEligibleForPublishedValue(leg)) return false;
  if (isQualifyingMainPlayAngleLeg(leg)) return false;
  if (leg.tags?.includes("Check news")) return false;
  if (!isMainPlayCoreMarket(leg.market)) return false;
  if (!mainPlayStructuralOk(leg)) return false;
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  if (price == null) return false;
  if (price + 1e-9 < DOUBLE_UP_VALUE_FILL_MIN || price > DOUBLE_UP_VALUE_FILL_MAX + 1e-9) {
    return false;
  }
  if (leg.probability + 1e-12 < DOUBLE_UP_VALUE_FILL_MIN_P) return false;
  const fair = edgeFairPrice(leg);
  if (!(fair > 1) || !publishedLegMeetsMinFair(price, fair)) return false;
  return true;
}

export function stampValueFillTag(legs: PickLeg[]): void {
  for (const leg of legs) {
    if (!legEligibleForPublishedValue(leg)) continue;
    if (!leg.tags) leg.tags = [];
    if (!leg.tags.includes("Value")) leg.tags.push("Value");
  }
}