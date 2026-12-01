import { useEffect, useState } from "react";
import type { DataIndexFile } from "@lib/data-index";
import { viewerTimeZone } from "@lib/viewer-slate";
import {
  dropCountdownParts,
  formatPublishCountdownLine,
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
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const tz = viewerTimeZone();
  const parts = index?.nextPublishAt
    ? dropCountdownParts(index.nextPublishAt, now, tz)
    : null;

  const primary =
    draftScoutedAt != null
      ? formatDraftAsOfLabel(draftScoutedAt, tz)
      : "Preview, not published";

  let suffix = "";
  if (parts && index?.nextPublishAt) {
    suffix = parts.done
      ? "· dropping now"
      : `· ${formatPublishCountdownLine(index.nextPublishAt, parts, tz)}`;
  } else if (!index?.nextPublishAt) {
    suffix = "· time TBC";
  }

  return (
    <section
      className="rounded-card border border-amber-400/25 bg-amber-500/[0.07] px-3 py-2 mb-3"
      data-testid="draft-preview-banner"
      aria-label="Draft preview, not published"
    >
      <p className="text-[12px] text-amber-100/90 leading-snug">
        {primary}
        {suffix ? <span className="text-amber-50/90 font-medium">{` ${suffix}`}</span> : null}
      </p>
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