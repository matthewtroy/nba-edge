import type { SlateGame } from "./types.js";
import { OFFICIAL_PUBLISH_SYDNEY } from "./app-publish-time.js";
import {
  isFinalSlateGame,
  slateAllFinal,
  slateLastTipMs,
} from "./scout-slate-status.js";

const SYDNEY = "Australia/Sydney";
const FALLBACK_HOURS_AFTER_LAST_TIP = 3;

export type ScoutOpenReason = "last game final" | "last tip+3h";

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

export function scoutWindowOpenReason(priorSlate: SlateGame[]): ScoutOpenReason | null {
  if (!priorSlate.length) return null;
  if (slateAllFinal(priorSlate)) return "last game final";
  return "last tip+3h";
}

/**
 * Scout opens after slate N is done: all finals on the live board, or last tip + 3h fallback.
 */
export function scoutWindowOpenAt(priorSlate: SlateGame[], _now = new Date()): Date {
  if (!priorSlate.length) return new Date(Number.MAX_SAFE_INTEGER);
  if (slateAllFinal(priorSlate)) {
    const lastTip = slateLastTipMs(priorSlate);
    if (lastTip != null) return new Date(lastTip);
  }
  const lastTip = slateLastTipMs(priorSlate);
  if (lastTip == null) return new Date(Number.MAX_SAFE_INTEGER);
  return new Date(lastTip + FALLBACK_HOURS_AFTER_LAST_TIP * 3_600_000);
}

export function isScoutPastPublishCutoff(now: Date): boolean {
  const { hour, minute } = sydneyWallParts(now);
  return (
    hour > OFFICIAL_PUBLISH_SYDNEY.hour ||
    (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute >= OFFICIAL_PUBLISH_SYDNEY.minute)
  );
}

export function isScoutWindowOpen(now: Date, priorSlate: SlateGame[]): boolean {
  if (!priorSlate.length || isScoutPastPublishCutoff(now)) return false;
  const openAt = scoutWindowOpenAt(priorSlate, now);
  if (slateAllFinal(priorSlate)) {
    return now.getTime() >= openAt.getTime();
  }
  return now.getTime() >= openAt.getTime();
}

/** @deprecated use isScoutWindowOpen with prior slate games */
export function isScoutWindowSydney(now: Date, openAt: Date): boolean {
  if (isScoutPastPublishCutoff(now)) return false;
  return now.getTime() >= openAt.getTime();
}

/** @deprecated use scoutWindowOpenAt */
export function scoutWindowOpenAtSydney(now: Date, priorSlate?: SlateGame[]): Date {
  return scoutWindowOpenAt(priorSlate ?? [], now);
}

export function scoutWindowMinutesLeft(now: Date): number {
  const { hour, minute } = sydneyWallParts(now);
  const publishMins = OFFICIAL_PUBLISH_SYDNEY.hour * 60 + OFFICIAL_PUBLISH_SYDNEY.minute;
  const nowMins = hour * 60 + minute;
  return Math.max(0, publishMins - nowMins);
}

export { isFinalSlateGame };