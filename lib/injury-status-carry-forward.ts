import type { InjuryEntry, InjuryStatus } from "./types.js";
import { AWAITING_OFFICIAL_REPORT_FLAG } from "./injury-admin-flags.js";
import { injuryStatusScopeKey } from "./injury-status-scope.js";
import { clampUnconfirmedInjuryUpgrade } from "./injury-status-clamp.js";

const TRACK = new Set<InjuryStatus>(["Out", "Doubtful", "Questionable"]);

function withAwaitingFlag(row: InjuryEntry): InjuryEntry {
  const flags = new Set(row.adminFlags ?? []);
  flags.add(AWAITING_OFFICIAL_REPORT_FLAG);
  return { ...row, adminFlags: [...flags] };
}

export { clampUnconfirmedInjuryUpgrade } from "./injury-status-clamp.js";

/**
 * Keep last-known Out/Doubtful/Questionable when the feed drops a row before the official report
 * explicitly clears them.
 */
export function applyInjuryStatusCarryForward(
  previous: InjuryEntry[],
  incoming: InjuryEntry[],
  sweepIso: string
): InjuryEntry[] {
  const byKey = new Map(incoming.map((r) => [injuryStatusScopeKey(r), r]));
  const out = incoming.map((row) => {
    const prev = previous.find((p) => injuryStatusScopeKey(p) === injuryStatusScopeKey(row));
    if (!prev || !TRACK.has(prev.status)) return row;
    return clampUnconfirmedInjuryUpgrade(row, prev);
  });

  for (const prev of previous) {
    if (!TRACK.has(prev.status)) continue;
    const key = injuryStatusScopeKey(prev);
    if (byKey.has(key)) continue;
    out.push(
      withAwaitingFlag({
        ...prev,
        updatedAt: sweepIso,
        source: prev.source,
      })
    );
  }
  return out;
}

export function isUnconfirmedInjuryUpgrade(entry: InjuryEntry): boolean {
  return (entry.adminFlags ?? []).includes(AWAITING_OFFICIAL_REPORT_FLAG);
}