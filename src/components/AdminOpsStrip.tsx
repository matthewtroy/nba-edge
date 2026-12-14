import { injuryStaleAlert } from "@lib/injury-stale-alert";
import { sweepWatchdogAlert } from "@lib/sweep-watchdog";
import { slateUnpublishedForSlate } from "@lib/publish-watchdog";
import { adminPipelinePanelLines } from "@lib/admin-pipeline-panel";
import { adminPrePublishAuditLines } from "@lib/admin-pre-publish-audit-panel";
import type { DataBundle } from "../hooks/useData";

/** Collapsible pipeline / credit notes — admin only. */
export function AdminOpsStrip({ data }: { data: DataBundle }) {
  const now = new Date();
  const alert = injuryStaleAlert(data.injuries, data.slate, now, data.meta.lastUpdated);
  const sweepAlert = sweepWatchdogAlert(data.sweepMeta?.lastSweepAt, data.slate, now);
  const publishAlert = slateUnpublishedForSlate(
    data.selectedDate,
    data.index?.nextSlateDate,
    Boolean(data.officialCard?.publishedAt),
    now
  );
  const unapplied = data.meta.officialReportUnapplied;

  const priorSlateForScout =
    data.index?.nextSlateDate && data.selectedDate < data.index.nextSlateDate
      ? data.slate
      : [];

  const pipelineLines = adminPipelinePanelLines({
    selectedDate: data.selectedDate,
    index: data.index,
    scoutMeta: data.scoutMeta ?? undefined,
    sweepMeta: data.sweepMeta ?? undefined,
    oddsCacheCreditsRemaining: data.oddsCacheCreditsRemaining,
    officialPublishedAt: data.officialCard?.publishedAt ?? null,
    priorSlate: priorSlateForScout,
    now,
  });

  return (
    <details
      className="mb-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] text-amber-100/85"
      data-testid="admin-ops-strip"
    >
      <summary className="cursor-pointer select-none text-white/50 text-xs list-none [&::-webkit-details-marker]:hidden">
        Admin · pipeline
      </summary>
      <div className="mt-2 space-y-1 leading-snug" data-testid="admin-pipeline-panel">
        {pipelineLines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {sweepAlert.message ? (
          <p data-testid="sweep-stale-banner">{sweepAlert.message}</p>
        ) : null}
        {publishAlert.message ? (
          <p data-testid="slate-unpublished-banner">{publishAlert.message}</p>
        ) : null}
        {alert.message ? <p>{alert.message}</p> : null}
        {unapplied ? (
          <p data-testid="official-report-unapplied">{unapplied}</p>
        ) : null}
        {adminPrePublishAuditLines(data.prePublishAudit).map((line) => (
          <p key={line} data-testid="admin-pre-publish-audit">
            {line}
          </p>
        ))}
        {data.meta.q1GameLogDataNote ? (
          <p data-testid="q1-game-log-data-note">{data.meta.q1GameLogDataNote}</p>
        ) : null}
      </div>
    </details>
  );
}