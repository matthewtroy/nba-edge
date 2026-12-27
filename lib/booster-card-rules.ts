import type { PickLeg } from "./types.js";

/** Booster multis must not be all points legs (Main Play composition may still be all pts). */
export function boosterAllPointsBlocked(legs: PickLeg[]): boolean {
  return legs.length > 0 && legs.every((l) => l.market === "pts");
}

/** 3PM booster steps at most one rung above the Main Play line. */
export function booster3pmStepWithinOneRung(
  mainLeg: PickLeg,
  candidate: PickLeg
): boolean {
  if (mainLeg.market !== "3pm") return true;
  return candidate.line <= mainLeg.line + 1 + 1e-9;
}