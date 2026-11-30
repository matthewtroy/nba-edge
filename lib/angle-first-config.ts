/** When false, official multis use pre–angle-first selection; angle/pecking still computed for admin. */
export const ANGLE_FIRST_OFFICIAL = false;

/** Matchup ranks are supporting copy only unless true and rank evidence exists. */
export const MATCHUP_COUNTS_AS_ANGLE = false;

let angleFirstOverride: boolean | null = null;

export function setAngleFirstOfficialOverride(v: boolean | null): void {
  angleFirstOverride = v;
}

export function angleFirstOfficialEnabled(): boolean {
  return angleFirstOverride ?? ANGLE_FIRST_OFFICIAL;
}

export function matchupCountsAsAngle(): boolean {
  return MATCHUP_COUNTS_AS_ANGLE;
}