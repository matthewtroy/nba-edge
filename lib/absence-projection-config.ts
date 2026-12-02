/** When true, beneficiaries of Out/Doubtful teammates get with/without log blends on minutes + stats. */
export const ABSENCE_PROJECTION_ADJUST_DEFAULT = false;

let absenceProjectionOverride: boolean | null = null;

export function setAbsenceProjectionAdjustOverride(v: boolean | null): void {
  absenceProjectionOverride = v;
}

export function absenceProjectionAdjustEnabled(): boolean {
  return absenceProjectionOverride ?? ABSENCE_PROJECTION_ADJUST_DEFAULT;
}