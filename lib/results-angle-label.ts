import { DD_ANGLE_TAG, TD_ANGLE_TAG } from "./dd-td-angle.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import { PRIORITY_ANGLE_TAGS } from "./priority-angles.js";

const PRIORITY_LABELS: Record<(typeof PRIORITY_ANGLE_TAGS)[number], string> = {
  "R1-ramp": "R1 ramp",
  "breaking-angle": "Breaking angle",
  "before-the-news": "Before the news",
};

/** Compact angle bucket for Results singles / CLV rows. */
export function resultsAngleLabel(tags: string[] | undefined): string {
  const t = tags ?? [];
  for (const tag of PRIORITY_ANGLE_TAGS) {
    if (t.includes(tag)) return PRIORITY_LABELS[tag];
  }
  if (t.includes(R1_RATE_TAG)) return "R1 rate";
  if (t.includes(DD_ANGLE_TAG)) return "DD angle";
  if (t.includes(TD_ANGLE_TAG)) return "TD angle";
  if (t.some((x) => /^R\d/.test(x) || x === "R")) return "Absence";
  return "Other";
}