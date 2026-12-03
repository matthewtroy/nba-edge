import type { PickLeg } from "./types.js";

const PROJECTED_STARTER_TAG = "Projected starter";
const CONFIRMED_STARTER_TAG = "Confirmed starter";
const RAMP_TAG = "R1-ramp";

/** Probability at the ramped minutes. At 0.5 the mean sits on the rung. */
const CAPPED_STARTER_MIN_P = 0.5;

/**
 * Projected starter on an R1-ramp, or a projected starter held under 24 minutes
 * by a return-from-injury cap.
 */
export function isCappedProjectedStarter(leg: PickLeg): boolean {
  const tags = leg.tags ?? [];
  const named = tags.includes(PROJECTED_STARTER_TAG) || tags.includes(CONFIRMED_STARTER_TAG);
  const ramp = tags.includes(RAMP_TAG);
  if (ramp && (named || (leg.starter === true && leg.starterEligible === true))) return true;
  return named && (leg.projectedMinutes ?? 0) > 0 && (leg.projectedMinutes ?? 0) < 24;
}

/** Per-minute production already priced at the ramped minutes, not a 24-minute floor. */
export function cappedStarterProductionOk(leg: PickLeg): boolean {
  if (!isCappedProjectedStarter(leg)) return false;
  if (!((leg.projectedMinutes ?? 0) > 0)) return false;
  return leg.probability + 1e-9 >= CAPPED_STARTER_MIN_P;
}

export function clearsMinutesFloor(leg: PickLeg, floor: number): boolean {
  if ((leg.projectedMinutes ?? 0) + 1e-9 >= floor) return true;
  return cappedStarterProductionOk(leg);
}
