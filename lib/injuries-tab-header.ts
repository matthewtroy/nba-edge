import type { InjuryEntry } from "./types.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";

export function injuriesTabUpdatedIso(injuries: InjuryEntry[]): string | null {
  let best = -1;
  let iso: string | null = null;
  for (const row of injuries) {
    const ms = injuryEntryRecencyMs(row);
    if (!Number.isFinite(ms) || ms <= best) continue;
    best = ms;
    iso = new Date(ms).toISOString();
  }
  return iso;
}

export function injuriesTabNbaReportIso(injuries: InjuryEntry[]): string | null {
  let best = -1;
  let iso: string | null = null;
  for (const row of injuries) {
    if (row.source !== "NBA Official") continue;
    const fromReport = row.reportTime ? Date.parse(row.reportTime) : NaN;
    const ms = Number.isFinite(fromReport) ? fromReport : injuryEntryRecencyMs(row);
    if (!Number.isFinite(ms) || ms <= best) continue;
    best = ms;
    iso = new Date(ms).toISOString();
  }
  return iso;
}