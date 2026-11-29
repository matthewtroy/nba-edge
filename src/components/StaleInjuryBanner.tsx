import { injuryStaleAlert } from "@lib/injury-stale-alert";
import type { DataBundle } from "../hooks/useData";

export function StaleInjuryBanner({ data }: { data: DataBundle }) {
  const now = new Date();
  const alert = injuryStaleAlert(data.injuries, data.slate, now, data.meta.lastUpdated);
  if (!alert.stale || !alert.message) return null;
  return (
    <div
      className="mb-3 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100/90"
      data-testid="stale-injury-banner"
    >
      {alert.message}
    </div>
  );
}