import { SCOUT_API_CREDITS_FLOOR } from "./scout-budget-ui.js";
import { sydneyYmd } from "./odds-budget.js";

/** Targeted news pull. Not part of the scout monthly cap. */
export const NEWS_CREDITS_PER_EVENT = 20;
export const NEWS_CREDITS_PER_DAY = 150;
export const NEWS_ODDS_COUNTS_AGAINST_SCOUT = false;

export const NEWS_ODDS_MARKETS = [
  "player_points",
  "player_assists",
  "player_rebounds",
  "player_threes",
  "player_double_double",
  "player_triple_double",
] as const;

export type NewsOddsQuote = {
  playerName: string;
  market: string;
  line: number;
  bookie: string;
  price: number;
};

export function newsPullCredits(input: {
  markets: number;
  spentThisEvent: number;
  spentToday: number;
  creditsRemaining: number | null;
}): { credits: number; allowed: boolean; reason?: string } {
  if (
    input.creditsRemaining != null &&
    input.creditsRemaining < SCOUT_API_CREDITS_FLOOR
  ) {
    return { credits: 0, allowed: false, reason: "floor" };
  }
  const roomEvent = Math.max(0, NEWS_CREDITS_PER_EVENT - input.spentThisEvent);
  const roomDay = Math.max(0, NEWS_CREDITS_PER_DAY - input.spentToday);
  let credits = Math.min(input.markets, roomEvent, roomDay);
  if (input.creditsRemaining != null) {
    const aboveFloor = input.creditsRemaining - SCOUT_API_CREDITS_FLOOR;
    credits = Math.min(credits, Math.max(0, aboveFloor));
  }
  if (credits <= 0) return { credits: 0, allowed: false, reason: "cap" };
  return { credits, allowed: true };
}

export type NewsOddsBudgetFile = { date: string; spent: number };

export function newsBudgetForDay(file: NewsOddsBudgetFile | null, now: Date): NewsOddsBudgetFile {
  const date = sydneyYmd(now);
  if (file?.date === date) return { date, spent: file.spent };
  return { date, spent: 0 };
}

/**
 * Pull one market at a time, stopping at the per-event cap, the daily cap,
 * and the shared 3,000-credit floor. The fetcher is injected so tests never
 * call the Odds API. Credits are not scout credits.
 */
export async function executeNewsOddsPull(input: {
  eventIds: string[];
  markets: readonly string[];
  spentToday: number;
  creditsRemaining: number | null;
  fetchMarket: (eventId: string, market: string) => Promise<NewsOddsQuote[]>;
}): Promise<{
  credits: number;
  calls: { eventId: string; market: string }[];
  quotes: NewsOddsQuote[];
  countsAgainstScout: false;
}> {
  const calls: { eventId: string; market: string }[] = [];
  const quotes: NewsOddsQuote[] = [];
  let spentToday = input.spentToday;
  let remaining = input.creditsRemaining;
  for (const eventId of input.eventIds) {
    let spentThisEvent = 0;
    for (const market of input.markets) {
      const plan = newsPullCredits({
        markets: 1,
        spentThisEvent,
        spentToday,
        creditsRemaining: remaining,
      });
      if (!plan.allowed) break;
      calls.push({ eventId, market });
      const rows = await input.fetchMarket(eventId, market);
      quotes.push(...rows);
      spentThisEvent += 1;
      spentToday += 1;
      if (remaining != null) remaining -= 1;
    }
  }
  return {
    credits: calls.length,
    calls,
    quotes,
    countsAgainstScout: NEWS_ODDS_COUNTS_AGAINST_SCOUT,
  };
}

/** Live pipeline only. Tests and dev servers must not pull. */
export function newsOddsLiveEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VITEST === "true" || env.NODE_ENV === "test") return false;
  if (env.NBA_EDGE_DEV === "1") return false;
  return true;
}
