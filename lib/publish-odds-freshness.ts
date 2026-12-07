import type { OddsCacheFile } from "./odds-cache-file.js";
import { SCOUT_MIN_BEFORE_PUBLISH_MS } from "./scout-schedule.js";

function maxIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

/** Prefer per-slate snapshot and scout prepublish pull over stale global lastPulled. */
export function resolveSlateOddsPulledAt(input: {
  slateDate: string;
  cache: OddsCacheFile;
  scoutLastPullAt?: string;
  runPullAt?: string;
  publishCacheOnly?: boolean;
}): string | undefined {
  const snap = input.cache.bySlateDate?.[input.slateDate];
  let at = snap?.lastPulled;
  at = maxIso(at, input.scoutLastPullAt);
  at = maxIso(at, input.runPullAt);
  if (!at && !input.publishCacheOnly) {
    at = input.cache.lastPulled;
  }
  return at;
}

/** True when publish tick prices are older than scout prepublish slot allowance. */
export function oddsStaleVsPrepublishWindow(input: {
  oddsPulledAt?: string;
  publishAt: Date;
  now: Date;
}): boolean {
  if (!input.oddsPulledAt) return true;
  const pulledMs = new Date(input.oddsPulledAt).getTime();
  if (!Number.isFinite(pulledMs)) return true;
  const latestAllowed =
    input.publishAt.getTime() - SCOUT_MIN_BEFORE_PUBLISH_MS - 15 * 60_000;
  return pulledMs < latestAllowed - 60_000;
}

export function formatOddsFreshnessLine(input: {
  slateDate: string;
  oddsPulledAt?: string;
  scoutLastPullAt?: string;
}): string {
  return (
    `Odds freshness ${input.slateDate}: card ${input.oddsPulledAt ?? "—"}` +
    ` · scout ${input.scoutLastPullAt ?? "—"}`
  );
}