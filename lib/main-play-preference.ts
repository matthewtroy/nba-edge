import type { PickLeg } from "./types.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { qualifiesMainPlayEvValueFill } from "./main-play-ev-value-fill.js";
import { cappedStarterProductionOk } from "./capped-starter-minutes.js";

export const MAIN_PLAY_STARTER_MINUTES = 28;

export function mainPlayPreferenceTier(leg: PickLeg, bookie?: string): number {
  const mins = leg.projectedMinutes ?? 0;
  const starterStar =
    leg.starter === true &&
    leg.starterEligible === true &&
    (mins >= MAIN_PLAY_STARTER_MINUTES || cappedStarterProductionOk(leg));
  const angle = isQualifyingMainPlayAngleLeg(leg);
  const rebAngle = angle && leg.market === "reb";
  if (rebAngle && starterStar) return 50;
  if (angle && starterStar) return 40;
  if (angle) return 30;
  if (qualifiesMainPlayEvValueFill(leg, bookie)) return 20;
  if (leg.market === "pts" || leg.market === "3pm") return 5;
  return 15;
}

export function compareMainPlayPreference(
  a: PickLeg,
  b: PickLeg,
  bookie?: string
): number {
  const ta = mainPlayPreferenceTier(a, bookie);
  const tb = mainPlayPreferenceTier(b, bookie);
  if (tb !== ta) return tb - ta;
  return 0;
}