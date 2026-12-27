import type { DataIndexFile } from "@lib/data-index";

/** Prefer index `lastUpdated` so refresh can skip meta.json when the slate is unchanged. */
export function viewerSlateVersion(
  index: DataIndexFile | null,
  slateDate: string,
  metaLastUpdated?: string
): string {
  const fromIndex = index?.dates.find((d) => d.date === slateDate)?.lastUpdated;
  if (fromIndex && fromIndex.length > 0) return fromIndex;
  if (metaLastUpdated && metaLastUpdated.length > 0) return metaLastUpdated;
  return "0";
}