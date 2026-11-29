/** 15-minute granularity for quiet-hour boundaries. */

export function parseHm(hm: string): { h: number; m: number } | null {
  const m = hm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59 || min % 15 !== 0) return null;
  return { h, m: min };
}

export function minutesSinceMidnightInZone(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const min = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + min;
}

/** Quiet window may cross midnight (e.g. 23:00–07:00 Sydney). */
export function inQuietHours(
  now: Date,
  startHm: string,
  endHm: string,
  timeZone: string
): boolean {
  const start = parseHm(startHm);
  const end = parseHm(endHm);
  if (!start || !end) return false;
  const cur = minutesSinceMidnightInZone(now, timeZone);
  const s = start.h * 60 + start.m;
  const e = end.h * 60 + end.m;
  if (s === e) return false;
  if (s < e) return cur >= s && cur < e;
  return cur >= s || cur < e;
}