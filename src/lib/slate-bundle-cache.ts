import type { DataBundle } from "../hooks/useData";

type CacheEntry = {
  slateDate: string;
  version: string;
  admin: boolean;
  bundle: Omit<DataBundle, "loading" | "error" | "errorKind" | "selectedDate">;
};

let entry: CacheEntry | null = null;

export function readSlateBundleCache(
  slateDate: string,
  version: string,
  admin: boolean
): CacheEntry["bundle"] | null {
  if (!entry) return null;
  if (entry.slateDate !== slateDate || entry.version !== version || entry.admin !== admin) {
    return null;
  }
  return entry.bundle;
}

export function writeSlateBundleCache(
  slateDate: string,
  version: string,
  admin: boolean,
  bundle: CacheEntry["bundle"]
): void {
  entry = { slateDate, version, admin, bundle };
}