import type { InjuryEntry, SlateGame } from "./types.js";

export const INJURY_STALE_MS = 45 * 60 * 1000;
export const GAME_WITHIN_MS = 24 * 60 * 60 * 1000;

export function injuriesFreshnessIso(
  injuries: InjuryEntry[],
  metaLastUpdated?: string
): string | undefined {
  let max = 0;
  for (const i of injuries) {
    for (const t of [i.reportTime, i.statusChangedAt, i.updatedAt]) {
      const ms = t ? Date.parse(t) : NaN;
      if (Number.isFinite(ms) && ms > max) max = ms;
    }
  }
  const metaMs = metaLastUpdated ? Date.parse(metaLastUpdated) : NaN;
  if (Number.isFinite(metaMs) && metaMs > max) max = metaMs;
  return max > 0 ? new Date(max).toISOString() : metaLastUpdated;
}

export function injuryStaleAlert(
  injuries: InjuryEntry[],
  slate: SlateGame[],
  now: Date,
  metaLastUpdated?: string
): { stale: boolean; freshAt?: string; nextTipIso?: string; message?: string } {
  const freshAt = injuriesFreshnessIso(injuries, metaLastUpdated);
  if (!freshAt) return { stale: false };
  const age = now.getTime() - Date.parse(freshAt);
  if (age <= INJURY_STALE_MS) return { stale: false, freshAt };

  const upcoming = slate
    .map((g) => ({ g, t: Date.parse(g.startTime) }))
    .filter((x) => Number.isFinite(x.t) && x.t > now.getTime() && x.t - now.getTime() <= GAME_WITHIN_MS)
  const next = upcoming.sort((a, b) => a.t - b.t)[0];
  if (!next) return { stale: false, freshAt };

  const min = Math.round(age / 60_000);
  return {
    stale: true,
    freshAt,
    nextTipIso: next.g.startTime,
    message: `Injury data older than 45 min (${min} min) — next tip ${next.g.awayTeam} @ ${next.g.homeTeam}`,
  };
}