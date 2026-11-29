import {
  EVENING_BACKUP_PUBLISH_SYDNEY,
  MISSED_PUBLISH_GUARD_SYDNEY,
  OFFICIAL_INJURY_SNAPSHOT_SYDNEY,
  OFFICIAL_PUBLISH_SYDNEY,
} from "./app-publish-time.js";

const SYDNEY = "Australia/Sydney";

function sydneyParts(d: Date): { y: number; m: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SYDNEY,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

/** UTC instant when Sydney wall-clock hits hour:minute today (or next calendar day if past). */
export function nextSydneyWallTime(
  now: Date,
  target: { hour: number; minute: number }
): Date {
  const stepMs = 30_000;
  const horizon = now.getTime() + 36 * 3_600_000;
  for (let t = now.getTime(); t < horizon; t += stepMs) {
    const d = new Date(t);
    const p = sydneyParts(d);
    if (p.hour === target.hour && p.minute === target.minute) {
      return d;
    }
  }
  return new Date(now.getTime() + 3_600_000);
}

export function sleepUntil(target: Date, now = new Date()): Promise<void> {
  const ms = Math.max(0, target.getTime() - now.getTime());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function eveningPrimaryWait(now = new Date()): Promise<void> {
  const injuryAt = nextSydneyWallTime(now, OFFICIAL_INJURY_SNAPSHOT_SYDNEY);
  const publishAt = nextSydneyWallTime(now, OFFICIAL_PUBLISH_SYDNEY);
  const waitInjury = injuryAt.getTime() - now.getTime();
  if (waitInjury > 0) await sleepUntil(injuryAt, now);
  const afterInjury = new Date();
  const waitPublish = publishAt.getTime() - afterInjury.getTime();
  if (waitPublish > 0) await sleepUntil(publishAt, afterInjury);
}

export function inEveningBackupWindow(now: Date): boolean {
  const { hour, minute } = sydneyParts(now);
  for (const slot of EVENING_BACKUP_PUBLISH_SYDNEY) {
    if (hour === slot.hour && minute === slot.minute) return true;
  }
  return false;
}

export function inMissedPublishGuard(now: Date): boolean {
  const { hour, minute } = sydneyParts(now);
  return (
    hour === MISSED_PUBLISH_GUARD_SYDNEY.hour &&
    minute >= MISSED_PUBLISH_GUARD_SYDNEY.minute
  );
}