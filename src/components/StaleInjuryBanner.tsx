import { injuryStaleAlert } from "@lib/injury-stale-alert";
import { sweepWatchdogAlert } from "@lib/sweep-watchdog";
import type { DataBundle } from "../hooks/useData";

export function StaleInjuryBanner({ data }: { data: DataBundle }) {
  const now = new Date();
  const alert = injuryStaleAlert(data.injuries, data.slate, now, data.meta.lastUpdated);
  const sweepAlert = sweepWatchdogAlert(data.sweepMeta?.lastSweepAt, data.slate, now);
  const unapplied = data.meta.officialReportUnapplied;
  if (
    (!alert.stale || !alert.message) &&
    (!sweepAlert.stale || !sweepAlert.message) &&
    !unapplied
  ) {
    return null;
  }
  return (
    <div
      className="mb-3 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100/90"
      data-testid="stale-injury-banner"
    >
      {sweepAlert.message ? (
        <p data-testid="sweep-stale-banner">{sweepAlert.message}</p>
      ) : null}
      {alert.message ? <p className={sweepAlert.message ? "mt-1" : undefined}>{alert.message}</p> : null}
      {unapplied ? (
        <p className={alert.message ? "mt-1" : undefined} data-testid="official-report-unapplied">
          {unapplied}
        </p>
      ) : null}
    </div>
  );
}