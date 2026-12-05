import type { PickLeg } from "../types.js";
import { legHasNegativeReturnRisk } from "../returning-teammate.js";

/** Downside leg-rule hits exclude from the Picks list; they are not Why-row copy. */
export function markLegNegativeRuleExcluded(leg: PickLeg): void {
  leg.negativeRuleExcluded = true;
}

export function legPassesPicksNegativeGate(leg: PickLeg): boolean {
  if (leg.formGuardExcluded === true) return false;
  if (leg.negativeRuleExcluded === true) return false;
  return true;
}

const NEGATIVE_RULE_REASON =
  /opponent still has size|pecking order.*discounted|role risk:|back:\s*fewer|bookie disagreement/i;
const FAIR_PCT_IN_REASON = /% vs fair|vs fair at/i;

/** Stored negatives, bookie gap, and fair-% lines must not show as Why copy. */
export function scrubNegativeRuleReasons(picks: PickLeg[]): void {
  for (const leg of picks) {
    if (leg.reasons?.length) {
      leg.reasons = leg.reasons.filter(
        (r) => !NEGATIVE_RULE_REASON.test(r.text) && !FAIR_PCT_IN_REASON.test(r.text)
      );
    }
    if (leg.reasonLine) {
      const parts = leg.reasonLine.split(" · ").filter((p) => {
        const t = p.trim();
        return (
          !NEGATIVE_RULE_REASON.test(t) && !FAIR_PCT_IN_REASON.test(t)
        );
      });
      leg.reasonLine = parts.length ? parts.join(" · ") : undefined;
    }
  }
}

/** Returning-teammate downside: exclude from Picks without showing role-risk copy. */
export function applyReturningTeammateExclusions(picks: PickLeg[]): void {
  for (const leg of picks) {
    const texts = (leg.reasons ?? []).map((r) => r.text);
    const negativeReturn =
      (leg.roleMinutesDropPct ?? 0) >= 0.15 - 1e-9 ||
      texts.some((t) => legHasNegativeReturnRisk(t));
    if (!negativeReturn) continue;
    markLegNegativeRuleExcluded(leg);
  }
  scrubNegativeRuleReasons(picks);
}