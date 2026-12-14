/** Single source for blend weights and feature gates (NBA Edge pricing). */

import type { CardTier } from "./card-tier.js";
import { TIER_RANK } from "./leg-tier.js";

/** Main Play bookie combined total (decimal product at chosen AU bookie). */
export const MAIN_PLAY_COMBINED_MIN = 8;
export const MAIN_PLAY_COMBINED_MAX = 20;
export const MAIN_PLAY_FALLBACK_MIN = 5;
export const BOOSTER_MAX_LEGS = 3;
export const BOOSTER_COMBINED_MAX = 40;

/** Prefer combined totals in this band before full $8–$20 pool (surplus only within band). */
export const MAIN_PLAY_SWEET_MIN = 8;
export const MAIN_PLAY_SWEET_MAX = 12;

export function mainPlayInSweetSpot(total: number): boolean {
  return total >= MAIN_PLAY_SWEET_MIN && total <= MAIN_PLAY_SWEET_MAX;
}

/** Rank Main Play: card tier → distinct games → EV (p×total) → leg count. */
export function compareMainPlayCandidates(
  a: {
    total: number;
    surplus: number;
    p: number;
    legCount?: number;
    gameCount?: number;
    cardTier?: CardTier | null;
  },
  b: {
    total: number;
    surplus: number;
    p: number;
    legCount?: number;
    gameCount?: number;
    cardTier?: CardTier | null;
  }
): number {
  const aRank = a.cardTier ? TIER_RANK[a.cardTier] : 0;
  const bRank = b.cardTier ? TIER_RANK[b.cardTier] : 0;
  if (aRank !== bRank) return bRank - aRank;
  const aGames = a.gameCount ?? 0;
  const bGames = b.gameCount ?? 0;
  if (aGames !== bGames) return bGames - aGames;
  const evA = a.p * a.total;
  const evB = b.p * b.total;
  if (Math.abs(evB - evA) > 1e-12) return evB - evA;
  const aLegs = a.legCount ?? 0;
  const bLegs = b.legCount ?? 0;
  if (aLegs !== bLegs) return bLegs - aLegs;
  return b.total - a.total;
}

/**
 * Required bookie edge vs combined fair along Main Play / Best SGM curve.
 * At $5 → 10%; at $20 → 75%; linear beyond for Best SGM.
 */
export const MAIN_PLAY_EDGE_AT_MIN = 0.1;
export const MAIN_PLAY_EDGE_AT_MAX = 0.75;

/** requiredEdge(total) = 0.10 + (total − min) × (0.65 ÷ span) */
export function requiredEdge(total: number): number {
  const span = MAIN_PLAY_COMBINED_MAX - MAIN_PLAY_COMBINED_MIN;
  const clamped = Math.max(
    MAIN_PLAY_COMBINED_MIN,
    Math.min(MAIN_PLAY_COMBINED_MAX, total)
  );
  return MAIN_PLAY_EDGE_AT_MIN + (clamped - MAIN_PLAY_COMBINED_MIN) * (0.65 / span);
}

/** (bookieTotal / combinedFair) − 1 */
export function actualEdgeFraction(bookieTotal: number, combinedFair: number): number {
  if (combinedFair <= 0) return 0;
  return bookieTotal / combinedFair - 1;
}

/** actualEdge / requiredEdge — higher is better */
export function edgeSurplus(bookieTotal: number, combinedFair: number): number {
  const req = requiredEdge(bookieTotal);
  if (req <= 0) return Number.POSITIVE_INFINITY;
  return actualEdgeFraction(bookieTotal, combinedFair) / req;
}

/** e.g. "$14.20, needs 50% edge, has 38%" */
export function formatEdgeShortfall(
  bookieTotal: number,
  actual: number,
  required: number
): string {
  const needsPct = Math.round(required * 100);
  const hasPct = Math.round(actual * 100);
  return `$${bookieTotal.toFixed(2)}, needs ${needsPct}% edge, has ${hasPct}%`;
}

/** Best Double Up combined bookie total band (~double your stake). */
export const DOUBLE_UP_MIN = 1.8;
export const DOUBLE_UP_MAX = 2.2;
/** Score penalty per leg beyond 2 when ranking Double Up candidates. */
export const DOUBLE_UP_EXTRA_LEG_PP = 0.03;

/** Per-leg fair band for Main Play (@ chosen bookie decimal when priced). */
export const MAIN_PLAY_LEG_FAIR_MIN = 1.4;
export const MAIN_PLAY_LEG_FAIR_MAX = 2.5;

/** Main Play: last-10 hit rate within this gap of model p (68.5% → 6/10). */
export const MAIN_PLAY_L10_GAP_PP = 0.1;

/** Same p threshold as `High probability` tag in `lib/pricing.ts`. */
export const MAIN_PLAY_HIGH_PROB_P = 0.72;

/** Games-tab high-probability leg bypass when price meets fair (not take-at). */
export const GAMES_TAB_HIGH_PROB_P = 0.7;

/** Flat minimum bookie edge vs fair for legs (8%). */
export const LEG_BOOK_MIN_EDGE = 0.08;

export function legMinEdgeMultiplier(): number {
  return 1 + LEG_BOOK_MIN_EDGE;
}

export function minBookiePriceForFair(fairPrice: number): number {
  return Math.round(fairPrice * legMinEdgeMultiplier() * 100) / 100;
}

/** Single helper: bookie decimal meets flat 8% edge vs fair. */
export function bookiePriceMeetsMinEdge(price: number, fairPrice: number): boolean {
  if (!Number.isFinite(price) || price <= 1 || fairPrice <= 0) return false;
  return price >= minBookiePriceForFair(fairPrice);
}

/** High-probability bypass: p at threshold and price at or above fair (not 97% of fair). */
export function bookieHighProbMeetsFair(
  price: number,
  fairPrice: number,
  probability: number,
  threshold = GAMES_TAB_HIGH_PROB_P
): boolean {
  if (probability < threshold) return false;
  return price >= fairPrice;
}

/** Official bet stake quantum and bands (freeze at publish). */
export const STAKE_UNIT_STEP = 0.05;

export function quantizeStakeUnits(units: number): number {
  if (units <= 0) return 0;
  return Math.round(Math.round(units / STAKE_UNIT_STEP) * STAKE_UNIT_STEP * 100) / 100;
}

/** Bet families that share a stake band table. Games-tab SGMs use the core table. */
export type StakeBandKind =
  | "mainPlay"
  | "doubleUp"
  | "boostSgm"
  | "q1Multi"
  | "gamesSgm"
  | "crossGameSgm"
  | "longshot"
  | "booster";

/** [max combined decimal (inclusive), units]; last row is the open-ended top band. */
const CORE_STAKE_BANDS: [number, number][] = [
  [20, 1],
  [50, 0.5],
  [100, 0.25],
  [Infinity, 0.1],
];
const CROSS_STAKE_BANDS: [number, number][] = [
  [20, 0.5],
  [50, 0.25],
  [100, 0.15],
  [Infinity, 0.1],
];
const LONG_STAKE_BANDS: [number, number][] = [
  [100, 0.1],
  [Infinity, 0.05],
];

export const STAKE_BANDS: Record<StakeBandKind, [number, number][]> = {
  mainPlay: CORE_STAKE_BANDS,
  doubleUp: CORE_STAKE_BANDS,
  boostSgm: CORE_STAKE_BANDS,
  q1Multi: CORE_STAKE_BANDS,
  gamesSgm: CORE_STAKE_BANDS,
  crossGameSgm: CROSS_STAKE_BANDS,
  longshot: LONG_STAKE_BANDS,
  booster: LONG_STAKE_BANDS,
};

/** Stake units for a bet from its published combined decimal, snapped to 0.05u. */
export function officialStakeUnits(
  kind: StakeBandKind,
  combinedPrice: number | undefined
): number {
  if (combinedPrice == null || combinedPrice <= 1) return 0;
  const bands = STAKE_BANDS[kind];
  const row = bands.find(([max]) => combinedPrice <= max) ?? bands[bands.length - 1]!;
  return quantizeStakeUnits(row[1]);
}

/** P_final = MODEL_WEIGHT × P_model + (1 − MODEL_WEIGHT) × P_market */
export const MODEL_WEIGHT = 0.6;
export const MARKET_WEIGHT = 1 - MODEL_WEIGHT;

/** Matchup pp adjustment OFF until explicitly enabled in product */
export const MATCHUP_ENABLED = false;

/** Shadow matchup probability on picks only (never cards / sort / edges). */
export const MATCHUP_SHADOW_ENABLED = true;

/** Matchup/pace copy on reasonLine only (no probability adjust) */
export const MATCHUP_REASONS_ENABLED = true;

/** 2026–27 regular season opening window (UTC); backfill counts games from this date only */
export const NBA_SEASON_OPENING_UTC = "2026-10-21";

export function nbaSeasonStartDate(): Date {
  return new Date(`${NBA_SEASON_OPENING_UTC}T12:00:00.000Z`);
}

/** Games tab Roughie mode: mixed same-game combos (normal filler + long-priced legs). */
export const ROUGHIE_LEG_MIN = 2.5;
export const ROUGHIE_LEG_MAX = 8;
export const ROUGHIE_NORMAL_MIN = 1.35;
export const ROUGHIE_NORMAL_MAX = 2.5;
export const ROUGHIE_MIN_LEGS = 2;
export const ROUGHIE_MAX_LEGS = 5;
export const ROUGHIE_MAX_ROUGHIE_LEGS = 2;