import { OFFICIAL_PUBLISH_SYDNEY } from "./app-publish-time.js";
import { publishAtForNextSlate } from "./index-schedule.js";
import { sydneyWallClock } from "./odds-budget.js";

export const SCOUT_TICK_TOLERANCE_MIN = 8;
export const SCOUT_PROPS_PROBE_MIN_INTERVAL_MS = 30 * 60_000;
export const SCOUT_MIN_BEFORE_PUBLISH_MS = 90 * 60_000;

export const SCOUT_SLOT_FIRST = "first";
export const SCOUT_SLOT_MID = "mid";
export const SCOUT_SLOT_PREPUBLISH = "prepublish";

export function scoutPublishAtForTargetSlate(targetSlateYmd: string, now = new Date()): Date {
  return new Date(publishAtForNextSlate(targetSlateYmd, now));
}

/** Midpoint and ~90min-before-publish pulls after the first props-backed pull. */
export function scoutFollowUpPullSchedule(
  openAt: Date,
  publishAt: Date
): { slotId: string; at: Date }[] {
  const openMs = openAt.getTime();
  const pubMs = publishAt.getTime();
  const span = pubMs - openMs;
  if (span <= SCOUT_MIN_BEFORE_PUBLISH_MS + 60_000) return [];

  const out: { slotId: string; at: Date }[] = [];
  const midMs = openMs + span / 2;
  const lateMs = pubMs - SCOUT_MIN_BEFORE_PUBLISH_MS;
  if (midMs > openMs + 60_000) {
    out.push({ slotId: SCOUT_SLOT_MID, at: new Date(midMs) });
  }
  if (lateMs > midMs + 60_000) {
    out.push({ slotId: SCOUT_SLOT_PREPUBLISH, at: new Date(lateMs) });
  }
  return out;
}

export function scoutPublishCutoffInstantOnSydneyEve(now: Date): Date {
  const stepMs = 60_000;
  const start = now.getTime() - 12 * 3_600_000;
  for (let t = start; t < start + 36 * 3_600_000; t += stepMs) {
    const d = new Date(t);
    const { hour, minute } = sydneyWallClock(d);
    if (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute === OFFICIAL_PUBLISH_SYDNEY.minute) {
      return d;
    }
  }
  return new Date(now.getTime() + 6 * 3_600_000);
}

export function pipelineTickMatchesInstant(
  now: Date,
  instant: Date,
  toleranceMin = SCOUT_TICK_TOLERANCE_MIN
): boolean {
  const diffMin = Math.abs(now.getTime() - instant.getTime()) / 60_000;
  return diffMin <= toleranceMin + 8;
}

export function nextScoutPullInstant(
  openAt: Date,
  publishAt: Date,
  slotsDone: string[],
  now: Date
): Date | null {
  if (!slotsDone.includes(SCOUT_SLOT_FIRST)) {
    return now.getTime() >= openAt.getTime() ? openAt : openAt;
  }
  for (const row of scoutFollowUpPullSchedule(openAt, publishAt)) {
    if (slotsDone.includes(row.slotId)) continue;
    if (now.getTime() >= row.at.getTime() - SCOUT_TICK_TOLERANCE_MIN * 60_000) {
      return row.at;
    }
    return row.at;
  }
  return null;
}