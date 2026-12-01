import { useEffect, useState } from "react";
import type { DataIndexFile } from "@lib/data-index";
import { viewerTimeZone } from "@lib/viewer-slate";
import {
  dropCountdownParts,
  formatTipsPublishLine,
} from "@lib/premium-drop-countdown";

interface Props {
  index: DataIndexFile | null;
  show: boolean;
}

export function OfficialDropCountdown({ index, show }: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  if (!show) return null;

  if (!index?.nextPublishAt) {
    return (
      <section
        className="rounded-card border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-transparent px-3 py-2.5 mb-3"
        aria-label="Official card publish countdown"
      >
        <p className="text-sm text-white/70">Next card time TBC</p>
      </section>
    );
  }

  const tz = viewerTimeZone();
  const parts = dropCountdownParts(index.nextPublishAt, now, tz);

  return (
    <section
      className="rounded-card border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-transparent px-3 py-2.5 mb-3"
      aria-label="Official card publish countdown"
    >
      <p className="text-sm text-white/80" aria-live="polite">
        {parts.done
          ? "Tips publishing now…"
          : formatTipsPublishLine(index.nextPublishAt, parts, tz)}
      </p>
    </section>
  );
}