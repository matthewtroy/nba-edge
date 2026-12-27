import type { InjuryEntry, InjuryStatus } from "./types.js";
import { AWAITING_OFFICIAL_REPORT_FLAG } from "./injury-admin-flags.js";

export function injuryStatusSeverity(status: InjuryStatus): number {
  if (status === "Out") return 4;
  if (status === "Doubtful") return 3;
  if (status === "Questionable") return 2;
  if (status === "Probable") return 1;
  return 0;
}

/** Block ESPN-only “healing” unless NBA Official explicitly published a better status. */
export function clampUnconfirmedInjuryUpgrade(pick: InjuryEntry, other: InjuryEntry): InjuryEntry {
  if (pick.source === "NBA Official") return pick;
  if (injuryStatusSeverity(pick.status) >= injuryStatusSeverity(other.status)) return pick;
  const flags = new Set(pick.adminFlags ?? []);
  flags.add(AWAITING_OFFICIAL_REPORT_FLAG);
  return { ...pick, status: other.status, adminFlags: [...flags] };
}