import type { PickLeg } from "../types.js";
import { gateLegReasons } from "../reason-gate.js";
import { topReasonLines } from "../leg-reason-types.js";
import { injuryReasonForMarket, orderedInjuryReasonTexts } from "../injury-reason.js";
import { PLAYBOOK_TAG_PREFIX } from "../playbook/apply.js";

/** Refresh reasonLine / reasons after leg rules when playbook did not set a headline. */
export function refreshLegReasonLinesAfterRules(picks: PickLeg[]): void {
  for (const leg of picks) {
    const playbookTagged = leg.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
    if (playbookTagged && leg.reasonLine?.trim()) continue;
    const gated = gateLegReasons(leg.reasons ?? [], leg.market, 3, leg.line);
    leg.reasons = gated;
    const injuryHeadline = injuryReasonForMarket(leg.reasons ?? [], leg.market);
    const also = orderedInjuryReasonTexts(leg.reasons ?? [], leg.market).slice(1);
    const factual = topReasonLines(
      gated.filter((r) => r.type !== "injury"),
      3
    );
    const parts = [injuryHeadline, ...also, factual].filter(Boolean);
    const line = parts.length ? parts.join(" · ") : undefined;
    if (line) leg.reasonLine = line;
  }
}