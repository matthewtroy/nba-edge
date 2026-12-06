import { DD_ANGLE_TAG, TD_ANGLE_TAG } from "./dd-td-angle.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import { PRIORITY_ANGLE_TAGS } from "./priority-angles.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";

const PRIORITY_LABELS: Record<(typeof PRIORITY_ANGLE_TAGS)[number], string> = {
  "R1-ramp": "R1 ramp",
  "breaking-angle": "Breaking angle",
  "before-the-news": "Before the news",
};

const PLAYBOOK_RESULT_LABELS: Record<string, string> = {
  R1: "R1",
  R2: "R2",
  R3: "R3",
  R4: "R4",
  R7: "R7",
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
  const playbookTag = t.find((x) => x.startsWith(PLAYBOOK_TAG_PREFIX));
  if (playbookTag) {
    const play = playbookTag.slice(PLAYBOOK_TAG_PREFIX.length);
    if (PLAYBOOK_RESULT_LABELS[play]) return PLAYBOOK_RESULT_LABELS[play];
    if (/^R\d/.test(play)) return play;
  }
  if (t.some((x) => /^R\d/.test(x))) {
    const raw = t.find((x) => /^R\d/.test(x))!;
    return PLAYBOOK_RESULT_LABELS[raw] ?? raw;
  }
  if (t.some((x) => x.startsWith("absence-freshness:") || /^absence$/i.test(x))) {
    return "absence";
  }
  return "Other";
}