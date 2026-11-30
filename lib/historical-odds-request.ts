/** Alternate player props only (no standard duplicates, no DD/TD). */
export const BACKFILL_HISTORICAL_MARKETS = [
  "player_points_alternate",
  "player_rebounds_alternate",
  "player_assists_alternate",
  "player_threes_alternate",
] as const;

export const HISTORICAL_ODDS_MARKETS = BACKFILL_HISTORICAL_MARKETS;

export const HISTORICAL_ODDS_REGION = "au";
export const DEFAULT_BACKFILL_REGIONS = "au";
export const HISTORICAL_ODDS_FORMAT = "decimal";
export const HISTORICAL_PROBE_MARKETS = ["player_points"] as const;
export const ODDS_API_STOP_REMAINING = 1000;

import { formatHistoricalOddsDateParam } from "./historical-date-iso.js";

const BASE = "https://api.the-odds-api.com/v4/historical/sports/basketball_nba";

/** Legacy fallback when a slate has no parseable tips (18:00 UTC on YYYY-MM-DD). */
export function historicalSlateEventsIso(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return formatHistoricalOddsDateParam(new Date(Date.UTC(y, m - 1, d, 18, 0, 0)));
}

/** Minutes before tip for historical snapshots (events list + per-event odds). */
export const HISTORICAL_SNAPSHOT_MINUTES_BEFORE_TIP = 120;

export function earliestSlateTipMs(games: { startTime: string }[]): number | undefined {
  let min: number | undefined;
  for (const g of games) {
    const t = Date.parse(g.startTime);
    if (!Number.isFinite(t)) continue;
    if (min == null || t < min) min = t;
  }
  return min;
}

/** Historical events list at ~2h before the earliest tip on the slate (not fixed 18:00 UTC). */
export function historicalEventsIsoBeforeEarliestTip(
  games: { startTime: string }[],
  slateYmd: string,
  minutesBefore = HISTORICAL_SNAPSHOT_MINUTES_BEFORE_TIP
): string {
  const tip = earliestSlateTipMs(games);
  if (tip == null) return historicalSlateEventsIso(slateYmd);
  const snap = tip - minutesBefore * 60_000;
  return formatHistoricalOddsDateParam(new Date(snap));
}

export function parseBackfillRegions(envValue?: string): string[] {
  const raw =
    (envValue && envValue.trim()) ||
    process.env.BACKFILL_REGIONS?.trim() ||
    DEFAULT_BACKFILL_REGIONS;
  return [...new Set(raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))];
}

export function historicalEventsUrl(apiKey: string, dateIso: string): string {
  const q = new URLSearchParams({ apiKey, date: dateIso });
  return `${BASE}/events?${q.toString()}`;
}

export type HistoricalEventOddsUrlOpts = {
  markets?: readonly string[];
  region?: string;
};

export function historicalEventOddsUrl(
  apiKey: string,
  eventId: string,
  dateIso: string,
  marketsOrOpts?: readonly string[] | HistoricalEventOddsUrlOpts
): string {
  let markets: readonly string[] = HISTORICAL_ODDS_MARKETS;
  let region = HISTORICAL_ODDS_REGION;
  if (Array.isArray(marketsOrOpts)) {
    markets = marketsOrOpts;
  } else if (marketsOrOpts) {
    const opts = marketsOrOpts as HistoricalEventOddsUrlOpts;
    markets = opts.markets ?? HISTORICAL_ODDS_MARKETS;
    region = opts.region ?? HISTORICAL_ODDS_REGION;
  }
  const q = new URLSearchParams({
    apiKey,
    regions: region,
    oddsFormat: HISTORICAL_ODDS_FORMAT,
    markets: markets.join(","),
    date: dateIso,
  });
  return `${BASE}/events/${encodeURIComponent(eventId)}/odds?${q.toString()}`;
}

export function parseOddsCreditsUsed(headers: Headers): number | undefined {
  const raw = headers.get("x-requests-used");
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function parseOddsCreditsRemaining(headers: Headers): number | undefined {
  const raw = headers.get("x-requests-remaining");
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function parseOddsCreditsLast(headers: Headers): number | undefined {
  const raw = headers.get("x-requests-last");
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function shouldStopOnLowCredits(remaining: number | undefined): boolean {
  return remaining != null && remaining < ODDS_API_STOP_REMAINING;
}

export type HistoricalFetchResult = {
  ok: boolean;
  status: number;
  json: unknown;
  remaining?: number;
  lastCost?: number;
  used?: number;
  /** True when a network round-trip completed (even if lastCost header was 0). */
  attempted?: boolean;
};

export async function fetchHistoricalJson(
  url: string,
  fetchImpl: typeof fetch = fetch
): Promise<HistoricalFetchResult> {
  const res = await fetchImpl(url, { cache: "no-store" });
  const remaining = parseOddsCreditsRemaining(res.headers);
  const lastCost = parseOddsCreditsLast(res.headers);
  const used = parseOddsCreditsUsed(res.headers);
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json, remaining, lastCost, used, attempted: true };
}