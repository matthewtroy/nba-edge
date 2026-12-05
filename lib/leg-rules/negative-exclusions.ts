import type { PickLeg } from "../types.js";

/** Downside leg-rule hits exclude from the Picks list; they are not Why-row copy. */
export function markLegNegativeRuleExcluded(leg: PickLeg): void {
  leg.negativeRuleExcluded = true;
}

export function legPassesPicksNegativeGate(leg: PickLeg): boolean {
  if (leg.formGuardExcluded === true) return false;
  if (leg.negativeRuleExcluded === true) return false;
  return true;
}

const NEGATIVE_RULE_REASON = /opponent still has size|pecking order.*discounted/i;

/** Strip legacy negative-rule reason lines after rules run (fixtures / older publishes). */
export function scrubNegativeRuleReasons(picks: PickLeg[]): void {
  for (const leg of picks) {
    if (!leg.reasons?.length) continue;
    leg.reasons = leg.reasons.filter((r) => !NEGATIVE_RULE_REASON.test(r.text));
  }
}