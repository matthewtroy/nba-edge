import type { SlateGame } from "./types.js";

/** Max age since last injury sweep / pipeline heartbeat before admin alert. */
export const SWEEP_STALE_MS = 45 * 60 * 1000;
/** Upcoming tip window for sweep watchdog (tighter than injury JSON stale alert). */
export const SWEEP_GAME_WITHIN_MS = 12 * 60 * 60 * 1000;

export function sweepWatchdogAlert(
  lastSweepAt: string | undefined,
  slate: SlateGame[],
  now: Date
): { stale: boolean; freshAt?: string; nextTipIso?: string; message?: string } {
  if (!lastSweepAt) return { stale: false };
  const sweptMs = Date.parse(lastSweepAt);
  if (!Number.isFinite(sweptMs)) return { stale: false };
  const age = now.getTime() - sweptMs;
  if (age <= SWEEP_STALE_MS) {
    return { stale: false, freshAt: lastSweepAt };
  }

  const upcoming = slate
    .map((g) => ({ g, t: Date.parse(g.startTime) }))
    .filter(
      (x) =>
        Number.isFinite(x.t) &&
        x.t > now.getTime() &&
        x.t - now.getTime() <= SWEEP_GAME_WITHIN_MS
    );
  const next = upcoming.sort((a, b) => a.t - b.t)[0];
  if (!next) return { stale: false, freshAt: lastSweepAt };

  const min = Math.round(age / 60_000);
  return {
    stale: true,
    freshAt: lastSweepAt,
    nextTipIso: next.g.startTime,
    message: `Injury sweep heartbeat older than 45 min (${min} min) — next tip ${next.g.awayTeam} @ ${next.g.homeTeam}`,
  };
}

/** GitHub Actions ::warning:: when sweep heartbeat is stale before tip. */
export function formatSweepWatchdogCiWarning(
  lastSweepAt: string | undefined,
  slate: SlateGame[],
  now: Date
): string | null {
  const alert = sweepWatchdogAlert(lastSweepAt, slate, now);
  if (!alert.stale || !alert.message) return null;
  return `sweep watchdog: ${alert.message} (lastSweepAt=${lastSweepAt})`;
}