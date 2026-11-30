const SYDNEY = "Australia/Sydney";

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseBackfillYmd(s: string): { y: number; m: number; d: number } | null {
  const m = YMD_RE.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y, m: mo, d };
}

export function addUtcDays(ymd: { y: number; m: number; d: number }, delta: number): string {
  const base = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12, 0, 0));
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}

/** Yesterday's calendar date in Australia/Sydney (YYYY-MM-DD). */
export function yesterdaySydneyYmd(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SYDNEY,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now.getTime() - 86_400_000));
}

export function resolveBackfillRange(input: {
  from: string;
  to?: string;
  now?: Date;
}): { from: string; to: string; dates: string[] } | { error: string } {
  const fromParts = parseBackfillYmd(input.from);
  if (!fromParts) return { error: "invalid from date" };
  const toRaw = input.to?.trim() ? input.to.trim() : yesterdaySydneyYmd(input.now);
  const toParts = parseBackfillYmd(toRaw);
  if (!toParts) return { error: "invalid to date" };
  const from = input.from.trim();
  const to = toRaw;
  if (from > to) return { error: "from after to" };
  const dates: string[] = [];
  let cur = from;
  const guard = 400;
  while (cur <= to && dates.length < guard) {
    dates.push(cur);
    if (cur === to) break;
    const p = parseBackfillYmd(cur)!;
    cur = addUtcDays(p, 1);
  }
  return { from, to, dates };
}