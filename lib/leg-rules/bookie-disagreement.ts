import type { PickLeg } from "../types.js";
import { modelMarketGapP } from "../leg-angle.js";

export const BOOKIE_DISAGREEMENT_TAG = "Bookie disagreement";

/** R13 — flag meaningful model vs bookie gap (reason + tag, not playbook). */
export function applyBookieDisagreementRules(picks: PickLeg[]): void {
  for (const leg of picks) {
    const gap = modelMarketGapP(leg);
    if (Math.abs(gap) < 0.08) continue;
    const dir = gap > 0 ? "model higher" : "bookie higher";
    const text = `Bookie disagreement: ${dir} by ${(Math.abs(gap) * 100).toFixed(0)}pp`;
    if (!leg.tags.includes(BOOKIE_DISAGREEMENT_TAG)) leg.tags.push(BOOKIE_DISAGREEMENT_TAG);
    if (!leg.reasons?.some((r) => /bookie disagreement/i.test(r.text))) {
      leg.reasons = [...(leg.reasons ?? []), { type: "price", text }];
    }
  }
}