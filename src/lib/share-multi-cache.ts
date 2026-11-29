import type { CaptureMultiCardShareInput } from "./share-multi-image";

export const SHARE_PNG_DEBOUNCE_MS = 5000;
export const SHARE_PNG_LIVE_REFRESH_MS = 30_000;

export function sharePngCacheVersion(input: CaptureMultiCardShareInput): string {
  const legIds = input.shareLegs.map((l) => l.id).join(",");
  const bookie =
    input.lockedBookie ??
    input.preferredBookie ??
    input.multi.bestBookie ??
    "";
  return [
    input.multi.type,
    input.multi.variant ?? "",
    input.multi.legs.join(","),
    legIds,
    bookie,
    input.officialDisplayOnly ? "1" : "0",
    input.slateDate ?? "",
  ].join("|");
}