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
  const astAngle = angle && leg.market === "ast";
  if (rebAngle && starterStar) return 50;
  if (astAngle && starterStar) return 45;
  if (rebAngle) return 40;
  if (leg.market === "reb" && starterStar) return 28;
  if (astAngle) return 26;
  if (leg.market === "reb") return 22;
  if (leg.market === "ast") return 20;
  if (angle) return 18;
  if (qualifiesMainPlayEvValueFill(leg, bookie)) return 16;
  if (leg.market === "pts") return 8;
  if (leg.market === "3pm") return 0;
  return 12;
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