/** When false, official multis use pre–angle-first selection; angle/pecking still computed for admin. */
export const ANGLE_FIRST_OFFICIAL = false;

/** Matchup ranks are supporting copy only unless true and rank evidence exists. */
export const MATCHUP_COUNTS_AS_ANGLE = false;

export function angleFirstOfficialEnabled(): boolean {
  return ANGLE_FIRST_OFFICIAL;
}

export function matchupCountsAsAngle(): boolean {
  return MATCHUP_COUNTS_AS_ANGLE;
}