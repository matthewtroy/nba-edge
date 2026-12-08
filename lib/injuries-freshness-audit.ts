import type { InjuryEntry } from "./types.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";

export const VIEWER_INJURIES_LAG_WARN_MS = 20 * 60 * 1000;

export function maxInjuryRecencyMs(entries: InjuryEntry[]): number | null {
  let best = -1;
  for (const row of entries) {
    const ms = injuryEntryRecencyMs(row);
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best >= 0 ? best : null;
}

/** Max `updatedAt` on data-branch injuries (persist / sweep write time). */
export function maxInjuryPersistedMs(entries: InjuryEntry[]): number | null {
  let best = -1;
  for (const row of entries) {
    const ms = Date.parse(row.updatedAt);
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best >= 0 ? best : null;
}

/** Latest NBA Official PDF `reportTime` in injuries.json. */
export function maxNbaOfficialReportMs(entries: InjuryEntry[]): number | null {
  let best = -1;
  for (const row of entries) {
    if (row.source !== "NBA Official") continue;
    const ms = row.reportTime ? Date.parse(row.reportTime) : NaN;
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best >= 0 ? best : null;
}

/**
 * Data-branch persist (`updatedAt`) vs latest NBA official `reportTime`.
 * Post–live-fetch (59552b7d), do not compare GitHub Pages build timestamps.
 */
export function injuriesBranchLagVsOfficialReport(input: {
  entries: InjuryEntry[];
  thresholdMs?: number;
}): { warn: boolean; lagMinutes: number | null; detail: string } {
  const threshold = input.thresholdMs ?? VIEWER_INJURIES_LAG_WARN_MS;
  const branchMs = maxInjuryPersistedMs(input.entries);
  const officialMs = maxNbaOfficialReportMs(input.entries);
  if (branchMs == null || officialMs == null) {
    return {
      warn: false,
      lagMinutes: null,
      detail: "missing branch persist or NBA official report time",
    };
  }
  const lagMs = officialMs - branchMs;
  if (lagMs <= threshold) {
    return {
      warn: false,
      lagMinutes: Math.round(lagMs / 60_000),
      detail: `persist ${formatIso(branchMs)} · NBA report ${formatIso(officialMs)}`,
    };
  }
  const lagMinutes = Math.round(lagMs / 60_000);
  return {
    warn: true,
    lagMinutes,
    detail: `data branch persist lags NBA report by ${lagMinutes} min (threshold ${Math.round(threshold / 60_000)} min)`,
  };
}

/** @deprecated use injuriesBranchLagVsOfficialReport — Pages vs branch is obsolete after live data-branch fetch */
export function viewerInjuriesLagVsBranch(input: {
  viewerInjuriesMs: number | null;
  branchInjuriesMs: number | null;
  now: Date;
  thresholdMs?: number;
}): { warn: boolean; lagMinutes: number | null; detail: string } {
  const threshold = input.thresholdMs ?? VIEWER_INJURIES_LAG_WARN_MS;
  const { viewerInjuriesMs, branchInjuriesMs } = input;
  if (viewerInjuriesMs == null || branchInjuriesMs == null) {
    return {
      warn: false,
      lagMinutes: null,
      detail: "missing viewer or branch injuries timestamp",
    };
  }
  const lagMs = branchInjuriesMs - viewerInjuriesMs;
  if (lagMs <= threshold) {
    return {
      warn: false,
      lagMinutes: Math.round(lagMs / 60_000),
      detail: `branch ${formatIso(branchInjuriesMs)} · viewer ${formatIso(viewerInjuriesMs)}`,
    };
  }
  const lagMinutes = Math.round(lagMs / 60_000);
  return {
    warn: true,
    lagMinutes,
    detail: `app-visible injuries lag data branch by ${lagMinutes} min (threshold ${Math.round(threshold / 60_000)} min)`,
  };
}

function formatIso(ms: number): string {
  return new Date(ms).toISOString();
}