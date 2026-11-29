/** When false, official multis use pre–angle-first selection; angle/pecking still computed for admin. */
export const ANGLE_FIRST_OFFICIAL = false;

export function angleFirstOfficialEnabled(): boolean {
  return ANGLE_FIRST_OFFICIAL;
}