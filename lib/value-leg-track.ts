import type { PickLeg } from "./types.js";
import type { LegTier } from "./leg-tier.js";
import { freezeLegTier } from "./leg-tier.js";
import { builderLegStrength } from "./builder-leg-eligibility.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { legHasSupportiveReason } from "./picks-supportive-filter.js";
import { bestExactLineAuPriceExBet365 } from "./best-line-bookie.js";
import { legBestMyBookieQuote, myBookieFeedKeys } from "./my-bookies.js";
import { DD_ANGLE_TAG, TD_ANGLE_TAG } from "./dd-td-angle.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import type { CardLegResult } from "./settle-core.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import { resultsAngleLabel } from "./results-angle-label.js";

const Q1_MARKETS = new Set(["q1pts", "q1reb", "q1ast"]);

/** Singles rule: best AU price (ex bet365) at least fair × 1.08. */
export const VALUE_SINGLE_MIN_EDGE = 1.08;
export const VALUE_SINGLE_STAKE_UNITS = 1;
export const VALUE_SINGLE_PRICE_MIN = 1.5;
export const VALUE_SINGLE_PRICE_MAX = 6;
export const VALUE_SINGLE_MAX = 10;

export function bestAuPriceExBet365(
  leg: Pick<PickLeg, "bookiePrices" | "bestBookie" | "bestPrice">
): { price: number; bookie: string } | null {
  return bestExactLineAuPriceExBet365(leg as PickLeg);
}

/** One Value single frozen at the 9pm publish (1u at the best AU price, ex bet365). */
export interface FrozenValueSingle {
  id: string;
  playerId: string;
  playerName: string;
  gameId: string;
  market: string;
  line: number;
  price: number;
  bookie: string;
  fairPrice: number;
  probability: number;
  legTier?: LegTier;
}

export function isValueSingle(leg: PickLeg): boolean {
  if (Q1_MARKETS.has(leg.market)) return false;
  if (!(leg.fairPrice > 1)) return false;
  const best = bestAuPriceExBet365(leg);
  return best != null && best.price >= leg.fairPrice * VALUE_SINGLE_MIN_EDGE;
}

function singlesSupportiveOk(leg: PickLeg): boolean {
  const hasReasonContext =
    (leg.reasons?.length ?? 0) > 0 ||
    Boolean(leg.reasonLine?.trim()) ||
    (leg.recentTenVsLine?.length ?? 0) > 0 ||
    (leg.lastTenStatValues?.length ?? 0) > 0;
  if (!hasReasonContext) return true;
  return legHasSupportiveReason(leg);
}

function milestoneComponentsOk(leg: PickLeg): boolean {
  if (leg.market !== "dd" && leg.market !== "td") return true;
  if (leg.market === "dd") return leg.tags.includes(DD_ANGLE_TAG);
  return leg.tags.includes(TD_ANGLE_TAG);
}

function valueSingleQuote(leg: PickLeg): { price: number; bookie: string } | null {
  const mine = legBestMyBookieQuote(leg.bookiePrices);
  if (!mine) return null;
  if (mine.price + 1e-9 < VALUE_SINGLE_PRICE_MIN || mine.price > VALUE_SINGLE_PRICE_MAX + 1e-9) {
    return null;
  }
  if (!(leg.fairPrice > 1) || mine.price + 1e-9 < leg.fairPrice * VALUE_SINGLE_MIN_EDGE) return null;
  const keys = new Set(myBookieFeedKeys(mine.bookie).map((k) => k.toLowerCase()));
  let bookie = mine.bookie;
  for (const [raw, price] of Object.entries(leg.bookiePrices ?? {})) {
    if (price !== mine.price || !keys.has(raw.toLowerCase())) continue;
    bookie = raw;
    break;
  }
  return { price: mine.price, bookie };
}

/** Value singles from a frozen picks copy; one per player/market/line, at most 10. */
export function freezeValueSingles(picks: PickLeg[]): FrozenValueSingle[] {
  const seen = new Set<string>();
  const ranked: { leg: PickLeg; quote: { price: number; bookie: string } }[] = [];
  for (const leg of picks) {
    if (Q1_MARKETS.has(leg.market) || !singlesSupportiveOk(leg)) continue;
    if ((!playbookPlayFromLeg(leg) && !(leg.tags ?? []).includes(R1_RATE_TAG)) || !milestoneComponentsOk(leg)) {
      continue;
    }
    const quote = valueSingleQuote(leg);
    if (!quote) continue;
    const key = `${leg.playerId}:${leg.market}:${leg.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ranked.push({ leg, quote });
  }
  ranked.sort((a, b) => {
    const strength = builderLegStrength(b.leg) - builderLegStrength(a.leg);
    if (strength !== 0) return strength;
    const edgeA = a.quote.price / a.leg.fairPrice;
    const edgeB = b.quote.price / b.leg.fairPrice;
    return edgeB - edgeA;
  });
  const cappedSeen = new Set<string>();
  const cappedLimited = ranked.filter(({ leg }) => {
    if (!(leg.tags ?? []).includes(R1_RATE_TAG)) return true;
    if (cappedSeen.has(leg.playerId)) return false;
    cappedSeen.add(leg.playerId);
    return true;
  });
  return cappedLimited.slice(0, VALUE_SINGLE_MAX).map(({ leg, quote }) => ({
    id: leg.id,
    playerId: leg.playerId,
    playerName: leg.playerName,
    gameId: leg.gameId,
    market: leg.market,
    line: leg.line,
    price: quote.price,
    bookie: quote.bookie,
    fairPrice: leg.fairPrice,
    probability: leg.probability,
    legTier: freezeLegTier(leg, quote.bookie),
  }));
}

export interface ValueLegRow {
  id: string;
  slateDate: string;
  playerName: string;
  market: string;
  line: number;
  result: CardLegResult;
  price: number;
  bookie: string;
  fairPrice: number;
  edgeVsFair: number;
  probability: number;
  legTier?: LegTier;
  angle?: string;
  /** Defaults to 1u flat single; official extras can use published stake (e.g. 0.2u longshot). */
  stakeUnits?: number;
}

export function valueLegRowsFromSingles(
  slateDate: string,
  singles: FrozenValueSingle[],
  graded: GradedProjectionLeg[]
): ValueLegRow[] {
  const byId = new Map(graded.map((g) => [g.id, g]));
  const rows: ValueLegRow[] = [];
  for (const s of singles) {
    const g = byId.get(s.id);
    if (!g || g.result === "void" || g.result === "pending") continue;
    rows.push({
      id: s.id,
      slateDate,
      playerName: s.playerName,
      market: s.market,
      line: s.line,
      result: g.result,
      price: s.price,
      bookie: s.bookie,
      fairPrice: s.fairPrice,
      edgeVsFair: s.price / s.fairPrice - 1,
      probability: s.probability,
      ...(s.legTier ? { legTier: s.legTier } : {}),
      angle: resultsAngleLabel(g.tags),
    });
  }
  return rows;
}

export function edgeBand(edge: number): string {
  const pct = edge * 100;
  if (pct < 5) return "0–5%";
  if (pct < 10) return "5–10%";
  if (pct < 15) return "10–15%";
  return "15%+";
}
