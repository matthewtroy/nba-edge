import { mapOddsMarket } from "./odds.js";
import type { PickLeg } from "./types.js";

export const GAME_LINE_MARKETS = ["spreads", "totals"] as const;

const LEG_TO_API: Record<string, string[]> = {
  pts: ["player_points", "player_points_alternate"],
  reb: ["player_rebounds", "player_rebounds_alternate"],
  ast: ["player_assists", "player_assists_alternate"],
  "3pm": ["player_threes", "player_threes_alternate"],
  q1pts: ["player_points_q1"],
  q1reb: ["player_rebounds_q1"],
  q1ast: ["player_assists_q1"],
  dd: ["player_double_double"],
  td: ["player_triple_double"],
};

export function oddsApiMarketsForLeg(leg: PickLeg): string[] {
  const direct = LEG_TO_API[leg.market];
  if (direct?.length) return direct;
  const mapped = mapOddsMarket(leg.market);
  if (mapped.startsWith("player_")) return [mapped];
  return [`player_${leg.market}`];
}

export function uniqueOddsApiMarketsForLegs(legs: PickLeg[]): string[] {
  const s = new Set<string>();
  for (const leg of legs) {
    for (const m of oddsApiMarketsForLeg(leg)) s.add(m);
  }
  return [...s].sort();
}

/** Credits: one per market per event (AU region). */
export function clvRecheckCreditsEstimate(marketCount: number): number {
  return Math.max(0, marketCount);
}