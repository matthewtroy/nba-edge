import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import {
  LEG_TIER_STRENGTH_THRESHOLDS,
  legHasWeakAbsence,
} from "./leg-tier.js";
import { computeLegStrength } from "./leg-strength.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { legHasNegativeRoleRisk } from "./role-risk.js";
import {
  bestPriceAtMyBookie,
  isExcludedFromMyBookies,
  myBookieFeedKeys,
  myFeedBookies,
} from "./my-bookies.js";
import {
  getAngleFirstContext,
  officialAngleGate,
} from "./angle-first-official.js";
import { publishedLegMeetsMinFair } from "./card-published-price-floor.js";
import { angleFirstOfficialEnabled } from "./angle-first-config.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import { legL10BandClampDriven } from "./l10-band-clamp.js";
import { isCheckPriceLeg } from "./price-sanity.js";

export type BuilderLegStrengthContext = {
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  ctx?: AngleFirstContext;
  slate?: SlateGame[];
  slateDate?: string;
  rootDir?: string;
};

export function cardBuilderMinFairMultiplier(): number {
  return 1 + LEG_TIER_STRENGTH_THRESHOLDS.cardMinPriceVsFair;
}

export function builderLegMeetsCardPrice(leg: PickLeg, bookie?: string): boolean {
  const price =
    bookie != null ? legPriceAtBookie(leg, bookie) : leg.bestPrice ?? null;
  if (price == null || price <= 1) return false;
  const fair = edgeFairPrice(leg);
  if (fair <= 1) return false;
  return publishedLegMeetsMinFair(price, fair);
}

export function bookieIsOnMyCardFeed(bookie: string): boolean {
  const lowered = bookie.toLowerCase();
  for (const feed of myFeedBookies()) {
    if (feed.toLowerCase() === lowered) return true;
    for (const alias of myBookieFeedKeys(feed)) {
      if (alias.toLowerCase() === lowered) return true;
    }
  }
  return false;
}

export function builderLegHasMyBookiePrice(leg: PickLeg, bookie?: string): boolean {
  if (bookie) {
    if (!bookieIsOnMyCardFeed(bookie)) return false;
    return legPriceAtBookie(leg, bookie) != null;
  }
  return myFeedBookies().some((b) => bestPriceAtMyBookie(leg.bookiePrices, b) != null);
}

export function builderLegHasAntiBet(leg: PickLeg): boolean {
  if (legHasNegativeRoleRisk(leg)) return true;
  if (leg.tags.includes("Check news")) return true;
  if (isCheckPriceLeg(leg)) return true;
  if (!angleFirstOfficialEnabled()) return false;
  const ctx = getAngleFirstContext();
  if (!ctx) return false;
  return !officialAngleGate(leg, ctx, { mutateLeg: false }).ok;
}

export function builderLegStrength(
  leg: PickLeg,
  input?: BuilderLegStrengthContext
): number {
  return computeLegStrength({
    leg,
    injuries: input?.injuries,
    logsByPlayer: input?.logsByPlayer,
    ctx: input?.ctx,
    slate: input?.slate,
    slateDate: input?.slateDate,
    rootDir: input?.rootDir,
  }).score;
}

/** Unified card/multi builder pool leg — no tier gate; strength floor is bronze display threshold. */
export function qualifiesCardBuilderLeg(
  leg: PickLeg,
  bookie?: string,
  input?: BuilderLegStrengthContext,
  opts?: { priceVsFair?: boolean }
): boolean {
  if (legL10BandClampDriven(leg)) return false;
  if (!playbookPlayFromLeg(leg) && !(leg.tags ?? []).includes(R1_RATE_TAG)) return false;
  if ((leg.tags ?? []).includes(R1_RATE_TAG)) {
    if (builderLegHasAntiBet(leg)) return false;
    if (!builderLegHasMyBookiePrice(leg, bookie)) return false;
    if (opts?.priceVsFair !== false && !builderLegMeetsCardPrice(leg, bookie)) return false;
    return true;
  }
  if (legHasWeakAbsence(leg)) return false;
  if (builderLegHasAntiBet(leg)) return false;
  if (!builderLegHasMyBookiePrice(leg, bookie)) return false;
  if (opts?.priceVsFair !== false && !builderLegMeetsCardPrice(leg, bookie)) return false;
  const strength = builderLegStrength(leg, input);
  if (strength + 1e-9 < LEG_TIER_STRENGTH_THRESHOLDS.bronzeMinStrength) return false;
  return true;
}

export function priceEdgeOverFairAtBookie(leg: PickLeg, bookie?: string): number {
  const price =
    bookie != null
      ? legPriceAtBookie(leg, bookie) ?? leg.bestPrice ?? 0
      : leg.bestPrice ?? 0;
  const fair = edgeFairPrice(leg);
  if (price <= 1 || fair <= 1) return -1;
  return price / fair - 1;
}

/** Strength first, then price vs fair at the shown bookie. */
export function compareCardBuilderLegs(
  a: PickLeg,
  b: PickLeg,
  bookie?: string,
  input?: BuilderLegStrengthContext
): number {
  const sa = builderLegStrength(a, input);
  const sb = builderLegStrength(b, input);
  if (sb !== sa) return sb - sa;
  const edgeA = priceEdgeOverFairAtBookie(a, bookie);
  const edgeB = priceEdgeOverFairAtBookie(b, bookie);
  if (edgeB !== edgeA) return edgeB - edgeA;
  return 0;
}