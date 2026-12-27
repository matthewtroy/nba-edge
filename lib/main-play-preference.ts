import type { PickLeg } from "./types.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { qualifiesMainPlayEvValueFill } from "./main-play-ev-value-fill.js";
import { cappedStarterProductionOk } from "./capped-starter-minutes.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";

const PREF_REB_ANGLE_PLAYS = new Set(["R1", "R2", "R4"]);

function preferenceRebAngle(leg: PickLeg): boolean {
  if (isQualifyingMainPlayAngleLeg(leg)) return leg.market === "reb";
  if (leg.market !== "reb") return false;
  const play = playbookPlayFromLeg(leg);
  if (!play || !PREF_REB_ANGLE_PLAYS.has(play)) return false;
  if (Number(leg.signals?.context?.angleStrength ?? 0) > 0) return true;
  return (leg.reasons ?? []).some((r) => r.type === "injury");
}

export const MAIN_PLAY_STARTER_MINUTES = 28;

export function mainPlayPreferenceTier(leg: PickLeg, bookie?: string): number {
  const mins = leg.projectedMinutes ?? 0;
  const starterStar =
    leg.starter === true &&
    leg.starterEligible === true &&
    (mins >= MAIN_PLAY_STARTER_MINUTES || cappedStarterProductionOk(leg));
  const angle = isQualifyingMainPlayAngleLeg(leg);
  const rebAngle = preferenceRebAngle(leg);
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