import type { SlateGame } from "./types.js";
import { OFFICIAL_PUBLISH_SYDNEY } from "./app-publish-time.js";
import { sydneyWallClock } from "./ci-run-mode.js";

const SYDNEY = "Australia/Sydney";
const UNPUBLISHED_BANNER_MINUTE = 25;

/** 10:15pm Sydney — admin banner when next slate still has no official card. */
export const SLATE_UNPUBLISHED_SYDNEY = { hour: 22, minute: 15 } as const;

export function slateUnpublishedWatchdogAlert(
  nextSlateDate: string | undefined,
  officialPublished: boolean,
  now: Date
): { show: boolean; message?: string } {
  if (!nextSlateDate || officialPublished) return { show: false };
  const { hour, minute } = sydneyWallClock(now);
  const thresholdMins =
    SLATE_UNPUBLISHED_SYDNEY.hour * 60 + SLATE_UNPUBLISHED_SYDNEY.minute;
  const nowMins = hour * 60 + minute;
  if (nowMins < thresholdMins) return { show: false };
  const publishLabel = `${OFFICIAL_PUBLISH_SYDNEY.hour}:${String(OFFICIAL_PUBLISH_SYDNEY.minute).padStart(2, "0")}`;
  const tip = now.toLocaleTimeString("en-AU", {
    timeZone: SYDNEY,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return {
    show: true,
    message: `Slate not published by 10:15pm Sydney — ${nextSlateDate} still building (expected ${publishLabel}; checked ${tip})`,
  };
}

export function nextSlateOfficialPublished(
  index: { nextSlateDate?: string | null; dates?: { date: string; status?: string }[] } | null,
  officialByDate: (date: string) => boolean
): boolean {
  const next = index?.nextSlateDate ?? undefined;
  if (!next) return true;
  const official = index?.dates?.find((d) => d.date === next && d.status === "official");
  if (official) return true;
  return officialByDate(next);
}

export function slateUnpublishedForSlate(
  slateDate: string,
  indexNext: string | null | undefined,
  hasOfficialCard: boolean,
  now: Date
): { show: boolean; message?: string } {
  if (hasOfficialCard) return { show: false };
  if (indexNext && slateDate !== indexNext) return { show: false };
  return slateUnpublishedWatchdogAlert(slateDate, false, now);
}