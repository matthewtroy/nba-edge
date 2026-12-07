import { normalizePlayerName } from "./player-names.js";
import { RUNGS } from "./pricing.js";
import type { Market } from "./types.js";

const CORE_MARKETS = new Set<Market>(["pts", "reb", "ast", "3pm", "q1pts", "q1reb", "q1ast"]);

/** Every priced line from the latest pull for one player+market (all bookie rungs). */
export function apiLinesForPlayerMarket(
  allOdds: Map<string, Record<string, number>> | undefined,
  playerName: string,
  market: Market
): number[] {
  if (!allOdds?.size) return [];
  const norm = normalizePlayerName(playerName);
  const lines = new Set<number>();
  for (const key of allOdds.keys()) {
    const parts = key.split("|");
    if (parts.length < 3) continue;
    const [name, mkt, lineStr] = parts;
    if (mkt !== market) continue;
    if (normalizePlayerName(name) !== norm) continue;
    const line = Number(lineStr);
    if (Number.isFinite(line) && line >= 1) lines.add(line);
  }
  return [...lines].sort((a, b) => a - b);
}

/** Canonical ladder plus every API line the feed quoted for this market. */
export function unionPricingLines(market: Market, apiLines: number[]): number[] {
  const key = market === "3pm" ? "3pm" : market;
  const canonical = RUNGS[key as keyof typeof RUNGS] ?? [];
  const merged = new Set<number>([...canonical, ...apiLines]);
  return [...merged].sort((a, b) => a - b);
}

export function isCorePropMarket(market: Market): boolean {
  return CORE_MARKETS.has(market);
}