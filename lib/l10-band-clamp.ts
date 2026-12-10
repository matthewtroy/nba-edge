import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { hitsAtLineSample } from "./leg-edge-fair.js";
import { absenceSamples } from "./absence-angle-engine.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { statValue } from "./leg-history.js";

/** Leg p was set by L10 ±band clamp/floor, not raw model or market blend. */
export function legL10BandClampDriven(leg: PickLeg): boolean {
  return leg.l10BandClampDriven === true;
}

/** Value tags, edge %, and card/alerts that imply +EV skip clamp-driven legs. */
export function legEligibleForPublishedValue(leg: PickLeg): boolean {
  if (legL10BandClampDriven(leg)) return false;
  if (leg.formGuardExcluded === true) return false;
  return true;
}

export function stripPublishedValueFromLeg(leg: PickLeg): void {
  if (!leg.tags?.length) return;
  leg.tags = leg.tags.filter((t) => t !== "Value");
}

function withoutSampleHitAtLineOnce(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): boolean {
  const logs = input.logsByPlayer.get(input.leg.playerId) ?? [];
  if (!logs.length) return false;
  const outs = input.injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      i.playerId &&
      (i.teamName === input.leg.team || i.teamId === input.leg.team)
  );
  for (const inj of outs) {
    const samples = absenceSamples(logs, inj.playerId!, input.logsByPlayer);
    if (!samples?.without.length) continue;
    const hits = samples.without.filter((g) => {
      const v = statValue(g, input.leg.market);
      return v != null && v + 1e-9 >= input.leg.line;
    }).length;
    if (hits >= 1) return true;
  }
  return false;
}

/** If X sits: skip 0/n L10 clears unless a without-absentee game hit this line once. */
export function contingentIfSitRungEligible(
  leg: PickLeg,
  input: {
    injuries: InjuryEntry[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
  }
): boolean {
  if (legL10BandClampDriven(leg)) return false;
  const sample = hitsAtLineSample(leg);
  if (!sample || sample.hits > 0) return true;
  if (sample.n < 8) return true;
  return withoutSampleHitAtLineOnce({
    leg,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  });
}