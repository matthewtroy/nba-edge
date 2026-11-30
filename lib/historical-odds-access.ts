/** Distinguish plan/key denial from zero-cost empty historical snapshots (20K plan). */

export type HistoricalAccessVerdict = "ok" | "empty" | "denied";

export function historicalAccessMessage(json: unknown): string | undefined {
  if (!json || typeof json !== "object") return undefined;
  const o = json as { message?: string; error?: string };
  const msg = (o.message ?? o.error ?? "").trim();
  return msg.length ? msg : undefined;
}

const DENIED_PATTERNS = [
  /invalid api key/i,
  /api key.*(inactive|disabled|missing)/i,
  /not subscribed/i,
  /usage plan/i,
  /access denied/i,
  /unauthorized/i,
];

export function isHistoricalAccessDenied(
  status: number,
  json: unknown,
  lastCost?: number
): boolean {
  if (status === 401 || status === 403) return true;
  const msg = historicalAccessMessage(json);
  if (msg && DENIED_PATTERNS.some((re) => re.test(msg))) {
    if (lastCost == null || lastCost > 0) return true;
  }
  return false;
}

export function parseHistoricalEventsList(json: unknown): {
  events: {
    id: string;
    home_team: string;
    away_team: string;
    commence_time?: string;
  }[];
  timestamp?: string;
  previousTimestamp?: string;
  nextTimestamp?: string;
} {
  if (!json || typeof json !== "object") {
    return { events: [] };
  }
  const root = json as {
    data?: unknown;
    timestamp?: string;
    previous_timestamp?: string;
    next_timestamp?: string;
  };
  const raw = Array.isArray(root.data) ? root.data : [];
  const events = raw
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
    .map((e) => ({
      id: String(e.id ?? ""),
      home_team: String(e.home_team ?? ""),
      away_team: String(e.away_team ?? ""),
      commence_time: e.commence_time != null ? String(e.commence_time) : undefined,
    }))
    .filter((e) => e.id.length > 0);
  return {
    events,
    timestamp: root.timestamp,
    previousTimestamp: root.previous_timestamp,
    nextTimestamp: root.next_timestamp,
  };
}

export function countHistoricalOddsOutcomes(json: unknown): number {
  if (!json || typeof json !== "object") return 0;
  const root = json as { data?: unknown };
  const data = root.data;
  if (!data || typeof data !== "object") return 0;
  const event = data as {
    bookmakers?: {
      markets?: { outcomes?: unknown[] }[];
    }[];
  };
  let n = 0;
  for (const bm of event.bookmakers ?? []) {
    for (const m of bm.markets ?? []) {
      n += (m.outcomes ?? []).length;
    }
  }
  return n;
}

export function historicalBookmakerKeys(json: unknown): string[] {
  if (!json || typeof json !== "object") return [];
  const root = json as { data?: unknown };
  const data = root.data;
  if (!data || typeof data !== "object") return [];
  const event = data as { bookmakers?: { key?: string; title?: string }[] };
  return (event.bookmakers ?? [])
    .map((b) => b.key ?? b.title ?? "")
    .filter((k) => k.length > 0);
}

export function classifyHistoricalResponse(
  status: number,
  json: unknown,
  lastCost?: number
): HistoricalAccessVerdict {
  if (isHistoricalAccessDenied(status, json, lastCost)) return "denied";
  if (status >= 400) return "empty";
  const events = parseHistoricalEventsList(json);
  if (events.events.length > 0) return "ok";
  const outcomes = countHistoricalOddsOutcomes(json);
  if (outcomes > 0) return "ok";
  if (json && typeof json === "object" && "data" in (json as object)) return "empty";
  return "empty";
}

export function regionHasHistoricalOdds(json: unknown): boolean {
  return countHistoricalOddsOutcomes(json) > 0;
}