import type { PickLeg } from "../types.js";
import { modelMarketGapP } from "../leg-angle.js";

export const BOOKIE_DISAGREEMENT_TAG = "Bookie disagreement";

/** R13 — flag meaningful model vs bookie gap (reason + tag, not playbook). */
export function applyBookieDisagreementRules(picks: PickLeg[]): void {
  for (const leg of picks) {
    const gap = modelMarketGapP(leg);
    if (Math.abs(gap) < 0.08) continue;
    if (!leg.tags.includes(BOOKIE_DISAGREEMENT_TAG)) leg.tags.push(BOOKIE_DISAGREEMENT_TAG);
  }
}