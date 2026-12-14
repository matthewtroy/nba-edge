/** Bump when `lib/grading.ts` (or settle grading policy) changes so frozen results rebuild. */
export const GRADER_VERSION = "2026-12-15-q1-untrusted-void";

export function resultsGraderCurrent(slice: { graderVersion?: string } | null | undefined): boolean {
  return slice?.graderVersion === GRADER_VERSION;
}
