import type { PickLeg } from "./types.js";
import { legPriceAtBookie } from "./single-bookie.js";
import {
  LEG_ROW_BADGE_WHITELIST,
  sortLegRowBadgeTags,
  visibleLegTags,
} from "./leg-display.js";
import { passesFormGuard } from "./form-guard.js";
import { legEligibleForPublishedValue } from "./l10-band-clamp.js";
import { edgeFairTakeAt } from "./leg-edge-fair.js";
import { PRICE_ONLY_TAG } from "./angle-first-official.js";
import { angleFirstOfficialEnabled } from "./angle-first-config.js";
import { CHECK_PRICE_TAG, isCheckPriceLeg, priceExceedsMedianOthers } from "./price-sanity.js";

export function hasValueAtBookie(leg: PickLeg, bookie: string): boolean {
  if (!legEligibleForPublishedValue(leg)) return false;
  if (!passesFormGuard(leg)) return false;
  const p = legPriceAtBookie(leg, bookie);
  return p != null && p >= edgeFairTakeAt(leg);
}

/** Value chip when the card's bookie meets take-at; keep Check price on Picks. */
export function displayLegRowTags(leg: PickLeg, bookie?: string): string[] {
  return displayTagsForBookie(leg, bookie);
}

/** Whitelisted badge pills for leg rows — never raw internal tags. */
export function legRowBadgeLabels(
  leg: PickLeg,
  bookie?: string,
  extra: string[] = []
): string[] {
  const labels: string[] = [];
  if (leg.tags?.includes("former_team")) labels.push("Former team");
  const visibleTags = visibleLegTags(leg.tags ?? []).filter((t) => {
    if (!LEG_ROW_BADGE_WHITELIST.has(t)) return false;
    if (!angleFirstOfficialEnabled() && t === PRICE_ONLY_TAG) return false;
    return true;
  });
  labels.push(...visibleTags);
  if (leg.blowoutRisk && !labels.includes("Blowout risk")) {
    labels.push("Blowout risk");
  }
  if (bookie) {
    labels.push(
      ...displayLegRowTags(leg, bookie).filter((t) => {
        if (!LEG_ROW_BADGE_WHITELIST.has(t)) return false;
        if (!angleFirstOfficialEnabled() && t === PRICE_ONLY_TAG) return false;
        return true;
      })
    );
  }
  labels.push(...extra.filter((t) => LEG_ROW_BADGE_WHITELIST.has(t)));
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const label of labels) {
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(label);
  }
  return sortLegRowBadgeTags(deduped);
}

export function displayTagsForBookie(leg: PickLeg, bookie?: string): string[] {
  const base = visibleLegTags(leg.tags).filter(
    (t) => t !== "Value" && t !== "Check prices" && t !== CHECK_PRICE_TAG
  );
  if (leg.blowoutRisk) base.push("Blowout risk");
  if (isCheckPriceLeg(leg)) base.push(CHECK_PRICE_TAG);
  if (bookie) {
    const p = legPriceAtBookie(leg, bookie);
    if (
      p != null &&
      priceExceedsMedianOthers(leg.bookiePrices, bookie, p) &&
      !base.includes(CHECK_PRICE_TAG)
    ) {
      base.push(CHECK_PRICE_TAG);
    }
    if (hasValueAtBookie(leg, bookie)) base.push("Value");
  }
  return base;
}