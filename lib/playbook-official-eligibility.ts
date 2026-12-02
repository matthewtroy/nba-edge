import type { PickLeg } from "./types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { playbookPlayPriority } from "./playbook/play-priority.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { bookiePriceMeetsMinEdge } from "./pricing-config.js";
import { LEG_TIER_STRENGTH_THRESHOLDS } from "./leg-tier.js";
import {
  compareCardBuilderLegs,
  qualifiesCardBuilderLeg,
} from "./builder-leg-eligibility.js";
import { passesFormGuard } from "./form-guard.js";
import { isMainPlayStatLine } from "./starter-eligibility.js";
import { legHasNegativeRoleRisk } from "./role-risk.js";
import { mainPlayReasonBeyondRankAvg } from "./leg-display.js";

/** Playbook official single-leg decimal band (exact line at shown bookie). */
export const PLAYBOOK_OFFICIAL_PRICE_MIN = 1.5;
export const PLAYBOOK_OFFICIAL_PRICE_MAX = 3;

export const PLAYBOOK_MAIN_LEGS_MIN = 2;
export const PLAYBOOK_MAIN_LEGS_MAX = 3;

export const LONGSHOT_LEG_PRICE_MIN = 2;
export const LONGSHOT_LEG_PRICE_MAX = 5;

export function playbookOfficialPoolActive(picks: PickLeg[]): boolean {
  return (
    picks.length > 0 &&
    picks.every((p) => playbookPlayFromLeg(p) != null)
  );
}

function legBookieDecimal(leg: PickLeg, bookie?: string): number | null {
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  return price != null && price > 1 ? price : null;
}

/** Playbook-tagged: break-even vs fair at bookie; untagged (non-official pool): 8% edge. */
export function playbookOfficialLegMeetsEdge(leg: PickLeg, bookie?: string): boolean {
  const price = legBookieDecimal(leg, bookie);
  if (price == null) return false;
  const fair = edgeFairPrice(leg);
  if (playbookPlayFromLeg(leg)) {
    return price + 1e-9 >= fair * (1 + LEG_TIER_STRENGTH_THRESHOLDS.cardMinPriceVsFair);
  }
  return bookiePriceMeetsMinEdge(price, fair);
}

export function playbookOfficialLegInBand(leg: PickLeg, bookie?: string): boolean {
  const price = legBookieDecimal(leg, bookie);
  if (price == null) return false;
  return price + 1e-9 >= PLAYBOOK_OFFICIAL_PRICE_MIN && price <= PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9;
}

export function qualifiesPlaybookOfficialLeg(leg: PickLeg, bookie?: string): boolean {
  if (!qualifiesCardBuilderLeg(leg, bookie)) return false;
  if (leg.tags.includes("Price only")) return false;
  if (!passesFormGuard(leg)) return false;
  if (!playbookOfficialLegInBand(leg, bookie)) return false;
  return playbookOfficialLegMeetsEdge(leg, bookie);
}

export function qualifiesPlaybookMainStructural(leg: PickLeg): boolean {
  return (
    leg.starter === true &&
    leg.starterEligible === true &&
    isMainPlayStatLine(leg.market, leg.line) &&
    !leg.market.startsWith("q1") &&
    !leg.tags.includes("Check news") &&
    !legHasNegativeRoleRisk(leg) &&
    mainPlayReasonBeyondRankAvg(leg)
  );
}

export function qualifiesPlaybookMainLeg(leg: PickLeg, bookie?: string): boolean {
  return (
    qualifiesPlaybookOfficialLeg(leg, bookie) &&
    qualifiesPlaybookMainStructural(leg)
  );
}

export function sortPlaybookOfficialLegs(a: PickLeg, b: PickLeg): number {
  const playA = playbookPlayFromLeg(a);
  const playB = playbookPlayFromLeg(b);
  const priA = playA ? playbookPlayPriority(playA) : 0;
  const priB = playB ? playbookPlayPriority(playB) : 0;
  if (priB !== priA) return priB - priA;
  const priceA = a.bestPrice ?? 0;
  const priceB = b.bestPrice ?? 0;
  const distA = Math.abs(priceA - 2.0);
  const distB = Math.abs(priceB - 2.0);
  if (distA !== distB) return distA - distB;
  const strengthCmp = compareCardBuilderLegs(a, b, a.bestBookie ?? undefined);
  if (strengthCmp !== 0) return strengthCmp;
  if (b.probability !== a.probability) return b.probability - a.probability;
  const edgeA = (a.bestPrice ?? 0) - a.takeAt;
  const edgeB = (b.bestPrice ?? 0) - b.takeAt;
  return edgeB - edgeA;
}