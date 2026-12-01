import type { SlateGame } from "./types.js";
import { OFFICIAL_PUBLISH_SYDNEY } from "./app-publish-time.js";

const SYDNEY = "Australia/Sydney";

/** Scout opens 4:00pm Sydney unless the current slate's last game is final earlier. */
export const SCOUT_OPEN_SYDNEY = { hour: 16, minute: 0 } as const;

export function sydneyWallParts(now: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
  };
}

export function scoutWindowOpenAtSydney(now: Date, currentSlate?: SlateGame[]): Date {
  const fallback = scoutOpenInstantOnCalendarDay(now, SCOUT_OPEN_SYDNEY);
  if (!currentSlate?.length) return fallback;
  const finals = currentSlate.filter((g) => g.status === "final" || g.status === "post");
  if (!finals.length) return fallback;
  const lastFinalMs = Math.max(
    ...finals.map((g) => Date.parse(g.startTime)).filter(Number.isFinite)
  );
  if (!Number.isFinite(lastFinalMs)) return fallback;
  return new Date(Math.min(fallback.getTime(), lastFinalMs));
}

function scoutOpenInstantOnCalendarDay(
  now: Date,
  target: { hour: number; minute: number }
): Date {
  const stepMs = 30_000;
  const start = now.getTime() - 12 * 3_600_000;
  for (let t = start; t < start + 36 * 3_600_000; t += stepMs) {
    const d = new Date(t);
    const p = sydneyWallParts(d);
    if (p.hour === target.hour && p.minute === target.minute) {
      return d;
    }
  }
  return now;
}

export function isScoutWindowSydney(now: Date, openAt: Date): boolean {
  const { hour, minute } = sydneyWallParts(now);
  const publishCutoff =
    hour > OFFICIAL_PUBLISH_SYDNEY.hour ||
    (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute >= OFFICIAL_PUBLISH_SYDNEY.minute);
  if (publishCutoff) return false;
  return now.getTime() >= openAt.getTime();
}

export function scoutWindowMinutesLeft(now: Date): number {
  const { hour, minute } = sydneyWallParts(now);
  const publishMins = OFFICIAL_PUBLISH_SYDNEY.hour * 60 + OFFICIAL_PUBLISH_SYDNEY.minute;
  const nowMins = hour * 60 + minute;
  return Math.max(0, publishMins - nowMins);
}