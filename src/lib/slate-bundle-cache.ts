import type { DataBundle } from "../hooks/useData";

export type SlateBundleProfile = "full" | "injuriesBadge";

type CacheEntry = {
  slateDate: string;
  version: string;
  admin: boolean;
  profile: SlateBundleProfile;
  bundle: Omit<
    DataBundle,
    "loading" | "loadingCore" | "error" | "errorKind" | "selectedDate"
  >;
};

const MAX_SLATES = 4;
const entries = new Map<string, CacheEntry>();

function entryKey(
  slateDate: string,
  version: string,
  admin: boolean,
  profile: SlateBundleProfile
): string {
  return `${slateDate}|${version}|${admin ? "1" : "0"}|${profile}`;
}

export function readSlateBundleCache(
  slateDate: string,
  version: string,
  admin: boolean,
  profile: SlateBundleProfile = "full"
): CacheEntry["bundle"] | null {
  const direct = entries.get(entryKey(slateDate, version, admin, profile));
  if (direct) return direct.bundle;
  if (profile === "injuriesBadge") {
    const full = entries.get(entryKey(slateDate, version, admin, "full"));
    if (full) return full.bundle;
  }
  return null;
}

export function writeSlateBundleCache(
  slateDate: string,
  version: string,
  admin: boolean,
  profile: SlateBundleProfile,
  bundle: CacheEntry["bundle"]
): void {
  entries.set(entryKey(slateDate, version, admin, profile), {
    slateDate,
    version,
    admin,
    profile,
    bundle,
  });
  while (entries.size > MAX_SLATES) {
    const first = entries.keys().next().value;
    if (first != null) entries.delete(first);
  }
}

export function clearSlateBundleCacheForTests(): void {
  entries.clear();
}