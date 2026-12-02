import type { InjuryEntry, PickLeg, SlateGame } from "../types.js";
import { findInjuryForPlayer, isOutOrDoubtful } from "../injury-match.js";
import { peckingVerdictForLeg, type PeckingBuildContext } from "../pecking-order.js";

export function spreadAbsForGame(slate: SlateGame[], gameId: string): number {
  const g = slate.find((x) => x.id === gameId);
  if (!g?.spread) return 0;
  return Math.abs(g.spread);
}

export function playbookGuardrailOk(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  slate: SlateGame[];
  pecking?: PeckingBuildContext;
  playRelievesPecking?: boolean;
}): { ok: boolean; why?: string } {
  const { leg } = input;
  if (leg.questionable) return { ok: false, why: "questionable" };
  if (
    !input.playRelievesPecking &&
    spreadAbsForGame(input.slate, leg.gameId) >= 10 &&
    leg.starterEligible &&
    leg.market === "pts"
  ) {
    return { ok: false, why: "blowout star pts" };
  }
  if (leg.ageB2B && leg.market === "pts" && (leg.projectedMinutes ?? 0) >= 24) {
    return { ok: false, why: "b2b age main" };
  }
  const inj = findInjuryForPlayer(input.injuries, {
    id: leg.playerId,
    name: leg.playerName,
    teamId: "",
  });
  if (inj && isOutOrDoubtful(inj.status)) return { ok: false, why: "absent self" };
  if (input.pecking && !input.playRelievesPecking) {
    const verdict = peckingVerdictForLeg(leg, input.pecking);
    if (verdict.blocked) return { ok: false, why: "pecking" };
  }
  return { ok: true };
}

export function playbookPriceOk(leg: PickLeg): boolean {
  if (!leg.bestPrice || leg.bestPrice <= 1) return false;
  if (leg.bestPrice > 5.01 && leg.probability * leg.bestPrice - 1 < 0.08 - 1e-9) return false;
  if (leg.bestPrice >= leg.fairPrice - 1e-6) return true;
  return leg.probability * leg.bestPrice - 1 >= 0.08 - 1e-9;
}