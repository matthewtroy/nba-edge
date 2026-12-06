const SYDNEY = "Australia/Sydney";

import { OFFICIAL_PUBLISH_SYDNEY } from "./app-publish-time.js";

/** Official publish Sydney (`PUBLISH_TIME_SYDNEY`) on the calendar eve before a slate folder date (YYYY-MM-DD). */
export function nextSydneyPublishIsoBeforeSlate(slateYmd: string): string {
  const anchor = new Date(`${slateYmd}T12:00:00.000Z`);
  const eveMs = anchor.getTime() - 86_400_000;
  const eveYmd = new Date(eveMs).toLocaleDateString("en-CA", { timeZone: SYDNEY });
  const eveStart = new Date(`${eveYmd}T00:00:00.000Z`).getTime();
  const stepMs = 60_000;
  for (let t = eveStart; t < eveStart + 86_400_000; t += stepMs) {
    const d = new Date(t);
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone: SYDNEY,
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    }).formatToParts(d);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? -1);
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? -1);
    if (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute === OFFICIAL_PUBLISH_SYDNEY.minute) {
      return d.toISOString();
    }
  }
  return new Date(
    eveStart +
      OFFICIAL_PUBLISH_SYDNEY.hour * 3_600_000 +
      OFFICIAL_PUBLISH_SYDNEY.minute * 60_000
  ).toISOString();
}

/**
 * Publish countdown for a future slate folder: official Sydney time on the eve before `slateYmd`,
 * or the next future publish slot when that eve is already past.
 */
export function publishAtForNextSlate(slateYmd: string, now = new Date()): string {
  const eve = nextSydneyPublishIsoBeforeSlate(slateYmd);
  if (new Date(eve).getTime() > now.getTime()) return eve;
  const upcoming = nextSydneyPublishIso(now);
  if (new Date(upcoming).getTime() > now.getTime()) return upcoming;
  return eve;
}

/** Official publish must never fall at or after the slate's first tip. */
export function capPublishAtBeforeFirstTip(
  publishIso: string,
  firstTipIso: string | null | undefined,
  slateYmd: string | null | undefined
): string {
  if (!firstTipIso) return publishIso;
  const tip = new Date(firstTipIso).getTime();
  const pub = new Date(publishIso).getTime();
  if (pub < tip) return publishIso;
  if (slateYmd) return nextSydneyPublishIsoBeforeSlate(slateYmd);
  return new Date(tip - 600_000).toISOString();
}

/** Next official publish Australia/Sydney as UTC ISO (pipeline official-card window). */
export function nextSydneyPublishIso(now = new Date()): string {
  const stepMs = 60_000;
  const horizon = now.getTime() + 48 * 3_600_000;
  for (let t = now.getTime() + stepMs; t < horizon; t += stepMs) {
    const d = new Date(t);
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone: SYDNEY,
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    }).formatToParts(d);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? -1);
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? -1);
    if (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute === OFFICIAL_PUBLISH_SYDNEY.minute) {
      return d.toISOString();
    }
  }
  const fallback = new Date(now.getTime() + 3 * 3_600_000);
  return fallback.toISOString();
}