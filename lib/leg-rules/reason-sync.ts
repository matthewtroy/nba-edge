import type { PickLeg } from "../types.js";
import { gateLegReasons } from "../reason-gate.js";
import { topReasonLines } from "../leg-reason-types.js";
import { PLAYBOOK_TAG_PREFIX } from "../playbook/apply.js";

/** Refresh reasonLine / reasons after leg rules when playbook did not set a headline. */
export function refreshLegReasonLinesAfterRules(picks: PickLeg[]): void {
  for (const leg of picks) {
    const playbookTagged = leg.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
    if (playbookTagged && leg.reasonLine?.trim()) continue;
    const gated = gateLegReasons(leg.reasons ?? [], leg.market, 3, leg.line);
    leg.reasons = gated;
    const line = topReasonLines(gated, 3);
    if (line) leg.reasonLine = line;
  }
}