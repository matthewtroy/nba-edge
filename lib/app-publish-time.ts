/** User-facing official card publish time (Australia/Sydney). */
export const PUBLISH_TIME_SYDNEY = "19:00";

function parseSydneyHm(hm: string): { hour: number; minute: number } {
  const [h, m] = hm.split(":");
  return { hour: Number(h), minute: Number(m) };
}

function formatPublishLabel(hm: string): string {
  const { hour, minute } = parseSydneyHm(hm);
  const h12 = hour % 12 || 12;
  const ampm = hour < 12 ? "am" : "pm";
  return `${h12}:${String(minute).padStart(2, "0")}${ampm}`;
}

function sydneyHmMinus(
  base: { hour: number; minute: number },
  deltaMin: number
): { hour: number; minute: number } {
  let total = base.hour * 60 + base.minute - deltaMin;
  while (total < 0) total += 24 * 60;
  return { hour: Math.floor(total / 60) % 24, minute: total % 60 };
}

function sydneyHmPlus(
  base: { hour: number; minute: number },
  deltaMin: number
): { hour: number; minute: number } {
  let total = base.hour * 60 + base.minute + deltaMin;
  return { hour: Math.floor(total / 60) % 24, minute: total % 60 };
}

export const OFFICIAL_PUBLISH_SYDNEY = parseSydneyHm(PUBLISH_TIME_SYDNEY);
export const OFFICIAL_PUBLISH_SYDNEY_LABEL = formatPublishLabel(PUBLISH_TIME_SYDNEY);
/** Injury snapshot five minutes before official publish. */
export const OFFICIAL_INJURY_SNAPSHOT_SYDNEY = sydneyHmMinus(OFFICIAL_PUBLISH_SYDNEY, 5);
/** Primary evening worker wakes ~15 minutes before publish. */
export const OFFICIAL_PRIMARY_WAKE_SYDNEY = sydneyHmMinus(OFFICIAL_PUBLISH_SYDNEY, 15);
/** Evening publish window opens 30 minutes before publish. */
export const EVENING_PUBLISH_SLOT_START_SYDNEY = sydneyHmMinus(OFFICIAL_PUBLISH_SYDNEY, 30);

export const MISSED_PUBLISH_GUARD_SYDNEY = { hour: 23, minute: 59 } as const;

/** Sydney minutes after official publish before a missing official card fails the run. */
export const OFFICIAL_PUBLISH_ALERT_GRACE_MIN = 20;

export function sydneyWallParts(now: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
  };
}

/** True when Sydney wall clock is at least grace minutes after the official publish slot. */
export function isOfficialPublishOverdueForAlert(
  now: Date,
  graceMin = OFFICIAL_PUBLISH_ALERT_GRACE_MIN
): boolean {
  const { hour, minute } = sydneyWallParts(now);
  const publishMins =
    OFFICIAL_PUBLISH_SYDNEY.hour * 60 + OFFICIAL_PUBLISH_SYDNEY.minute;
  const nowMins = hour * 60 + minute;
  return nowMins >= publishMins + graceMin;
}

/** Evening backup publish attempts (Sydney local), offsets after official publish. */
const BACKUP_OFFSETS_MIN = [2, 15, 30, 50] as const;
export const EVENING_BACKUP_PUBLISH_SYDNEY: { hour: number; minute: number }[] =
  BACKUP_OFFSETS_MIN.map((d) => sydneyHmPlus(OFFICIAL_PUBLISH_SYDNEY, d));