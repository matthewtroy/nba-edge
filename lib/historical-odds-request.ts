export const HISTORICAL_ODDS_MARKETS = [
  "player_points_alternate",
  "player_rebounds_alternate",
  "player_assists_alternate",
  "player_threes_alternate",
  "player_double_double",
  "player_triple_double",
] as const;

export const HISTORICAL_ODDS_REGION = "au";
export const HISTORICAL_ODDS_FORMAT = "decimal";
export const ODDS_API_STOP_REMAINING = 1000;

const BASE = "https://api.the-odds-api.com/v4/historical/sports/basketball_nba";

export function historicalEventsUrl(apiKey: string, dateIso: string): string {
  const q = new URLSearchParams({ apiKey, date: dateIso });
  return `${BASE}/events?${q.toString()}`;
}

export function historicalEventOddsUrl(
  apiKey: string,
  eventId: string,
  dateIso: string,
  markets: readonly string[] = HISTORICAL_ODDS_MARKETS
): string {
  const q = new URLSearchParams({
    apiKey,
    regions: HISTORICAL_ODDS_REGION,
    oddsFormat: HISTORICAL_ODDS_FORMAT,
    markets: markets.join(","),
    date: dateIso,
  });
  return `${BASE}/events/${encodeURIComponent(eventId)}/odds?${q.toString()}`;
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
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return {
    ok: res.ok,
    status: res.status,
    json,
    remaining,
    lastCost,
    attempted: true,
  };
}