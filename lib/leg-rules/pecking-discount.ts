import type { InjuryEntry, PickLeg, PlayerGameLog } from "../types.js";
import { peckingVerdictForLeg, type PeckingBuildContext } from "../pecking-order.js";

/** Third-rebounder (and deeper) pecking without angle — model discount on high reb rungs. */
export function applyPeckingDiscountRules(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): void {
  const ctx: PeckingBuildContext = {
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  };
  for (const leg of input.picks) {
    if (leg.market !== "reb" && leg.market !== "q1reb") continue;
    if (leg.line < 10) continue;
    const verdict = peckingVerdictForLeg(leg, ctx);
    if (!verdict.blocked || verdict.rank == null || verdict.rank < 3) continue;
    const base = leg.modelProbability ?? leg.probability;
    leg.modelProbability = Math.max(0.03, base * 0.82);
    leg.probability = Math.max(0.03, (leg.probability ?? base) * 0.88);
    const note = verdict.label ?? `Pecking order: ${verdict.rank}rd rebounder`;
    if (!leg.reasons?.some((r) => /pecking order/i.test(r.text))) {
      leg.reasons = [...(leg.reasons ?? []), { type: "context", text: `${note} — discounted` }];
    }
  }
}