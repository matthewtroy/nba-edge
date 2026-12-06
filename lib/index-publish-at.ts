import type { DataIndexDateEntry } from "./data-index.js";
import type { DataIndexFile } from "./data-index.js";
import { nextSydneyPublishIso } from "./index-schedule.js";

/** After publish, the next card is the following official Sydney publish, not the instant of this publish. */
export function nextPublishAtAfterOfficialRun(
  index: DataIndexFile,
  now: Date,
  opts: { publishNow?: boolean; republishCard?: boolean; entries: DataIndexDateEntry[] }
): DataIndexFile {
  if (!opts.publishNow && !opts.republishCard) return index;
  const published = opts.entries.some((e) => e.status === "official");
  if (!published) return index;
  return { ...index, nextPublishAt: nextSydneyPublishIso(now) };
}