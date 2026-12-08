import { isInjuryRedistributionReason } from "./injury-reason.js";
import type { PlayerReturnContext } from "./returning-teammate.js";

/** Skip ±20pp L10 band when minutes/role shift is already modeled in reasons or return context. */
export function skipL10SanityBandFromPricingCtx(input: {
  reasons?: string[];
  returnContext?: PlayerReturnContext;
}): boolean {
  if (input.returnContext) {
    const { towardWithBlend, minutesDropPct } = input.returnContext;
    if (towardWithBlend > 0.15) return true;
    if (minutesDropPct != null && Math.abs(minutesDropPct) > 0.06) return true;
  }
  for (const text of input.reasons ?? []) {
    if (isInjuryRedistributionReason(text)) return true;
    if (/^role risk:/i.test(text)) return true;
    if (/back:\s*fewer/i.test(text)) return true;
  }
  return false;
}