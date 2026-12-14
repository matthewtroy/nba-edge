import fs from "fs";
import path from "path";
import { atomicWriteJsonSync, readJsonFile } from "./atomic-json.js";
import type { PlayerTrackingDay, TrackingCacheFile } from "./player-tracking-cache-types.js";

export type { PlayerTrackingDay, TrackingCacheFile } from "./player-tracking-cache-types.js";

export function trackingCachePath(rootDir: string, slateDate: string): string {
  return path.join(rootDir, "public/data/tracking", `${slateDate}.json`);
}

export function loadTrackingCacheFromDataRoot(
  dataRoot: string,
  slateDate: string
): TrackingCacheFile | null {
  const p = path.join(dataRoot, "tracking", `${slateDate}.json`);
  if (!fs.existsSync(p)) return null;
  try {
    return readJsonFile<TrackingCacheFile>(p, { slateDate, nbaStatus: "blocked", players: {} });
  } catch {
    throw new Error(`corrupt tracking cache at ${p}`);
  }
}

export function loadTrackingCache(
  rootDir: string,
  slateDate: string
): TrackingCacheFile | null {
  const p = trackingCachePath(rootDir, slateDate);
  if (!fs.existsSync(p)) return null;
  try {
    return readJsonFile<TrackingCacheFile>(p, { slateDate, nbaStatus: "blocked", players: {} });
  } catch {
    throw new Error(`corrupt tracking cache at ${p}`);
  }
}

export function writeTrackingCache(rootDir: string, cache: TrackingCacheFile): void {
  const p = trackingCachePath(rootDir, cache.slateDate);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  atomicWriteJsonSync(p, cache);
}