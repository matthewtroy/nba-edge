import {
  EVENING_BACKUP_PUBLISH_SYDNEY,
  MISSED_PUBLISH_GUARD_SYDNEY,
  OFFICIAL_INJURY_SNAPSHOT_SYDNEY,
  OFFICIAL_PUBLISH_SYDNEY,
} from "./app-publish-time.js";

const SYDNEY = "Australia/Sydney";

/** GitHub Actions must not block longer than this waiting for Sydney publish. */
export const MAX_SLEEP_MS = 30 * 60 * 1000;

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

export type SleepUntilResult = "slept" | "skipped_far" | "skipped_past";

/** Sleep only when target is within {@link MAX_SLEEP_MS}; otherwise log and skip. */
export function sleepUntil(
  target: Date,
  now = new Date(),
  log = console.log
): Promise<SleepUntilResult> {
  const ms = target.getTime() - now.getTime();
  if (ms <= 0) return Promise.resolve("skipped_past");
  if (ms > MAX_SLEEP_MS) {
    const min = Math.round(ms / 60_000);
    log(
      `evening-wait: skip sleep — target ${target.toISOString()} is ${min} min away (>${MAX_SLEEP_MS / 60_000} min cap)`
    );
    return Promise.resolve("skipped_far");
  }
  const wait = Math.min(ms, MAX_SLEEP_MS);
  return new Promise((resolve) => {
    setTimeout(() => resolve("slept"), wait);
  });
}

export type EveningPrimaryWaitResult = {
  injury: SleepUntilResult;
  publish: SleepUntilResult;
};

export async function eveningPrimaryWait(
  now = new Date(),
  log = console.log
): Promise<EveningPrimaryWaitResult> {
  const injuryAt = nextSydneyWallTime(now, OFFICIAL_INJURY_SNAPSHOT_SYDNEY);
  const publishAt = nextSydneyWallTime(now, OFFICIAL_PUBLISH_SYDNEY);
  const injury = await sleepUntil(injuryAt, now, log);
  const afterInjury = new Date();
  const publish = await sleepUntil(publishAt, afterInjury, log);
  if (injury === "skipped_far" || publish === "skipped_far") {
    log("evening-primary: continue without full wait (backup cron will publish)");
  }
  return { injury, publish };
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