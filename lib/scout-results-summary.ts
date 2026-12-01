import { earlyVsPublishCloseSummary, type ScoutPriceTrackFile } from "./scout-price-track.js";

export function formatEarlyVsPublishAdminLines(track: ScoutPriceTrackFile): string[] {
  const { overall } = earlyVsPublishCloseSummary(track);
  const lines: string[] = ["Early vs publish vs close"];
  lines.push(
    `Overall (n=${overall.n}): first scout avg ${fmt(overall.firstScoutAvg)} · publish ${fmt(overall.publishAvg)} · close ${fmt(overall.closeAvg)}`
  );
  return lines;
}

function fmt(v?: number): string {
  return v != null ? v.toFixed(2) : "—";
}