import { normalizePlayerName } from "../../lib/player-names.js";
import { isOverOutcome, oddsApiMarketToLeg, overLineToModelRung } from "../../lib/odds.js";
import {
  ODDS_CORE_MARKETS,
  ODDS_THREES_MARKETS,
  oddsMarketsForEventPull,
  oddsMarketsForProbe,
} from "../../lib/odds-coverage.js";
import { GAME_LINE_MARKETS } from "../../lib/clv-markets.js";
import type { SlateGame } from "../../lib/types.js";
import { matchOddsEventIdForGame } from "../../lib/odds-team-match.js";

export { ODDS_CORE_MARKETS, ODDS_THREES_MARKETS };

export async function listOddsEvents(
  apiKey: string
): Promise<{ events: { id: string; home_team: string; away_team: string; commence_time: string }[]; remaining?: number }> {
  const url = `https://api.the-odds-api.com/v4/sports/basketball_nba/events?apiKey=${apiKey}`;
  const res = await fetch(url, { cache: "no-store" });
  const remaining = res.headers.get("x-requests-remaining");
  if (!res.ok) return { events: [] };
  const events = (await res.json()) as { id: string; home_team: string; away_team: string; commence_time: string }[];
  return { events, remaining: remaining ? Number(remaining) : undefined };
}

export function matchOddsEventId(
  game: SlateGame,
  events: { id: string; home_team: string; away_team: string; commence_time?: string }[]
): string | undefined {
  return matchOddsEventIdForGame(game, events);
}

export async function fetchOddsForEventMarkets(
  apiKey: string,
  eventId: string,
  markets: string[]
): Promise<{ data: unknown; remaining?: number }> {
  if (!markets.length) return { data: null };
  const marketsParam = markets.join(",");
  const url = `https://api.the-odds-api.com/v4/sports/basketball_nba/events/${eventId}/odds?apiKey=${apiKey}&regions=au&oddsFormat=decimal&markets=${marketsParam}`;
  const res = await fetch(url, { cache: "no-store" });
  const remaining = res.headers.get("x-requests-remaining");
  return {
    data: res.ok ? await res.json() : null,
    remaining: remaining ? Number(remaining) : undefined,
  };
}

/** spreads + totals only (~2 credits/event). */
export async function fetchGameLinesForEvent(
  apiKey: string,
  eventId: string
): Promise<{ data: unknown; remaining?: number }> {
  return fetchOddsForEventMarkets(apiKey, eventId, [...GAME_LINE_MARKETS]);
}

export async function fetchOddsForEvent(
  apiKey: string,
  eventId: string
): Promise<{ data: unknown; remaining?: number }> {
  const markets = oddsMarketsForEventPull().join(",");
  const url = `https://api.the-odds-api.com/v4/sports/basketball_nba/events/${eventId}/odds?apiKey=${apiKey}&regions=au&oddsFormat=decimal&markets=${markets}`;
  const res = await fetch(url, { cache: "no-store" });
  const remaining = res.headers.get("x-requests-remaining");
  return {
    data: res.ok ? await res.json() : null,
    remaining: remaining ? Number(remaining) : undefined,
  };
}

/** One AU region × extended props (Q1 + DD/TD) — one event, one credit per market requested. */
export async function fetchProbeExtendedMarkets(
  apiKey: string,
  eventId: string,
  markets: string[] = [...oddsMarketsForProbe()]
): Promise<{ data: unknown; remaining?: number }> {
  const marketsParam = markets.join(",");
  const url = `https://api.the-odds-api.com/v4/sports/basketball_nba/events/${eventId}/odds?apiKey=${apiKey}&regions=au&oddsFormat=decimal&markets=${marketsParam}`;
  const res = await fetch(url, { cache: "no-store" });
  const remaining = res.headers.get("x-requests-remaining");
  return {
    data: res.ok ? await res.json() : null,
    remaining: remaining ? Number(remaining) : undefined,
  };
}

/** One AU region × player_points — cheapest prop probe (1 credit). */
export async function fetchProbePlayerPoints(
  apiKey: string,
  eventId: string
): Promise<{ data: unknown; remaining?: number }> {
  const url = `https://api.the-odds-api.com/v4/sports/basketball_nba/events/${eventId}/odds?apiKey=${apiKey}&regions=au&oddsFormat=decimal&markets=player_points`;
  const res = await fetch(url, { cache: "no-store" });
  const remaining = res.headers.get("x-requests-remaining");
  return {
    data: res.ok ? await res.json() : null,
    remaining: remaining ? Number(remaining) : undefined,
  };
}

export function extractBestOddsFlexible(events: unknown[]): Map<string, { price: number; bookie: string }> {
  return extractOddsBundles(events).best;
}

export function extractOddsBundles(events: unknown[]): {
  best: Map<string, { price: number; bookie: string }>;
  all: Map<string, Record<string, number>>;
} {
  const map = new Map<string, { price: number; bookie: string }>();
  const all = new Map<string, Record<string, number>>();
  for (const ev of events) {
    if (!ev) continue;
    const e = ev as {
      bookmakers?: {
        title: string;
        markets?: { key: string; outcomes?: { name: string; price: number; description?: string; point?: number }[] }[];
      }[];
    };
    for (const bm of e.bookmakers ?? []) {
      if (bm.title.toLowerCase().includes("bet365")) continue;
      for (const market of bm.markets ?? []) {
        const mKey = oddsApiMarketToLeg(market.key);
        for (const out of market.outcomes ?? []) {
          const combo = mKey === "dd" || mKey === "td";
          if (combo) {
            if (!/yes/i.test(out.name ?? "") && !isOverOutcome(out.name ?? "")) continue;
          } else if (!isOverOutcome(out.name ?? "")) continue;
          let player = out.description?.trim() ?? "";
          if (!player && out.name) {
            const m = out.name.match(/^(.+?)\s+Over/i);
            player = (m?.[1] ?? out.name.split(" ").slice(0, 2).join(" ")).trim();
          }
          if (!player) continue;
          let modelLine = 1;
          if (!combo) {
            const raw = out.point ?? Number(out.name.match(/over\s+(\d+(?:\.\d+)?)/i)?.[1]);
            if (raw == null || !Number.isFinite(raw)) continue;
            const plus = out.name.match(/(\d+)\s*\+/);
            modelLine = plus ? Number(plus[1]) : overLineToModelRung(raw);
          }
          if (modelLine < 1) continue;
          const key = `${normalizePlayerName(player)}|${mKey}|${modelLine}`;
          const prev = map.get(key);
          if (!prev || out.price > prev.price) {
            map.set(key, { price: out.price, bookie: bm.title });
          }
          const books = all.get(key) ?? {};
          const cur = books[bm.title];
          if (cur == null || out.price > cur) books[bm.title] = out.price;
          all.set(key, books);
        }
      }
    }
  }
  return { best: map, all };
}

/** Map model lookup keys to normalized map */
export function oddsMapForPricing(
  normalized: Map<string, { price: number; bookie: string }>
): Map<string, { price: number; bookie: string }> {
  const map = new Map<string, { price: number; bookie: string }>();
  for (const [k, v] of normalized) {
    map.set(k, v);
    const [name, market, line] = k.split("|");
    const displayKey = `${name}|${market}|${line}`;
    map.set(displayKey, v);
  }
  return map;
}