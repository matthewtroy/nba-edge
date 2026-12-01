import { useEffect, useState } from "react";
import type { DataIndexFile } from "@lib/data-index";
import { viewerTimeZone } from "@lib/viewer-slate";
import {
  dropCountdownParts,
  formatCountdownClock,
} from "@lib/premium-drop-countdown";
import { formatDraftAsOfLabel } from "@lib/draft-card-file";

interface Props {
  index: DataIndexFile | null;
  /** Admin-only publish_now / scheduled skip line from meta.json */
  publishSkipReason?: string;
  officialReportUnapplied?: string;
  draftScoutedAt?: string;
}

/** Slim banner for admin-only draft multis / SGMs before official publish. */
export function DraftPreviewBanner({
  index,
  publishSkipReason,
  officialReportUnapplied,
  draftScoutedAt,
}: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const parts = index?.nextPublishAt
    ? dropCountdownParts(index.nextPublishAt, now, viewerTimeZone())
    : null;
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <section
      className="rounded-card border border-amber-400/25 bg-amber-500/[0.07] px-3 py-2 mb-3"
      data-testid="draft-preview-banner"
      aria-label="Draft preview, not published"
    >
      <p className="text-[12px] text-amber-100/90 leading-snug">
        {draftScoutedAt
          ? formatDraftAsOfLabel(draftScoutedAt)
          : "Preview, not published · publishes at 9:50 pm"}
        {parts && !parts.done ? (
          <span className="tabular-nums text-amber-50 font-semibold ml-1.5">
            · {formatCountdownClock(parts)}
          </span>
        ) : null}
        {parts?.done ? (
          <span className="text-amber-100/70 ml-1">· dropping now</span>
        ) : null}
        {!index?.nextPublishAt ? (
          <span className="text-amber-100/60 ml-1">· time TBC</span>
        ) : null}
      </p>
      {parts && !parts.done && reduced ? (
        <p className="text-[11px] text-amber-100/70 mt-0.5 tabular-nums">
          {formatCountdownClock(parts)}
        </p>
      ) : null}
      {publishSkipReason ? (
        <p
          className="text-[11px] text-amber-100/75 mt-1 leading-snug"
          data-testid="publish-skip-reason"
        >
          {publishSkipReason}
        </p>
      ) : null}
      {officialReportUnapplied ? (
        <p
          className="text-[11px] text-amber-100/75 mt-1 leading-snug"
          data-testid="official-report-unapplied"
        >
          {officialReportUnapplied}
        </p>
      ) : null}
    </section>
  );
}