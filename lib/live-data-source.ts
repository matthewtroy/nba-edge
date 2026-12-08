import type { DataIndexFile } from "./data-index.js";
import type { InjuryEntry } from "./types.js";
import type { NewsEvent } from "./news-events.js";

/** Raw JSON on the `data` branch (viewer injuries / index — not the Pages bundle). */
export const DATA_BRANCH_RAW_BASE =
  "https://raw.githubusercontent.com/matthewtroy/nba-edge/data/public/data/";

/** Bucket cache-bust param so fetches reuse the same URL within this window. */
export const LIVE_DATA_CACHE_TTL_MS = 2 * 60 * 1000;

export function liveDataVersion(nowMs = Date.now()): string {
  return String(Math.floor(nowMs / LIVE_DATA_CACHE_TTL_MS));
}

export function dataBranchRawUrl(relativePath: string, version = liveDataVersion()): string {
  const clean = relativePath.replace(/^\//, "");
  return `${DATA_BRANCH_RAW_BASE}${clean}?v=${encodeURIComponent(version)}`;
}

export type LiveDataFile = "index.json" | "injuries.json" | "news-events.json";

export async function fetchDataBranchJson<T>(
  relativePath: string,
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const url = dataBranchRawUrl(relativePath);
  const res = await fetchImpl(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`data branch fetch ${res.status}: ${relativePath}`);
  }
  return (await res.json()) as T;
}

export async function tryFetchDataBranchJson<T>(
  relativePath: string,
  fetchImpl: typeof fetch = fetch
): Promise<T | null> {
  try {
    return await fetchDataBranchJson<T>(relativePath, fetchImpl);
  } catch {
    return null;
  }
}

export function slateLiveRelativePaths(slateDate: string): {
  injuries: string;
  newsEvents: string;
} {
  const prefix = slateDate ? `${slateDate}/` : "";
  return {
    injuries: `${prefix}injuries.json`,
    newsEvents: `${prefix}news-events.json`,
  };
}

export async function fetchLiveIndex(
  fetchImpl: typeof fetch = fetch
): Promise<DataIndexFile | null> {
  return tryFetchDataBranchJson<DataIndexFile>("index.json", fetchImpl);
}

export async function fetchLiveInjuriesForSlate(
  slateDate: string,
  fetchImpl: typeof fetch = fetch
): Promise<InjuryEntry[] | null> {
  const { injuries } = slateLiveRelativePaths(slateDate);
  return tryFetchDataBranchJson<InjuryEntry[]>(injuries, fetchImpl);
}

export async function fetchLiveNewsEventsForSlate(
  slateDate: string,
  fetchImpl: typeof fetch = fetch
): Promise<NewsEvent[] | null> {
  const { newsEvents } = slateLiveRelativePaths(slateDate);
  const raw = await tryFetchDataBranchJson<NewsEvent[]>(newsEvents, fetchImpl);
  return raw ?? null;
}