import type { MultiBet, MultiType, PickLeg } from "./types.js";

/** Default multiplier when a card multi has 2+ legs from the same game. */
export const SAME_GAME_HAIRCUT_DEFAULT = 0.87;

const HAIRCUT_TYPES = new Set<MultiType>([
  "mainPlay",
  "doubleUp",
  "booster",
  "boostSgm",
]);

export const SAME_GAME_SGM_NOTE = "includes SGM - bookie price may be lower";
export const SAME_GAME_SGM_PROXY_NOTE = "same-game SGM proxy";

export function sameGameHaircutFactor(): number {
  const raw = process.env.NBA_EDGE_SAME_GAME_HAIRCUT;
  if (raw == null || raw === "") return SAME_GAME_HAIRCUT_DEFAULT;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 1) return SAME_GAME_HAIRCUT_DEFAULT;
  return n;
}

export function legsShareAGame(legs: PickLeg[]): boolean {
  const seen = new Set<string>();
  for (const leg of legs) {
    if (seen.has(leg.gameId)) return true;
    seen.add(leg.gameId);
  }
  return false;
}

/** Distinct games covered (for prefer-one-per-game ranking). */
export function distinctGameCount(legs: PickLeg[]): number {
  return new Set(legs.map((l) => l.gameId)).size;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function haircutTotals(bet: MultiBet, factor: number): MultiBet {
  const next: MultiBet = { ...bet };
  if (next.bestBookieTotal != null && next.bestBookieTotal > 1) {
    next.bestBookieTotal = round2(next.bestBookieTotal * factor);
  }
  if (next.buildBookieTotal != null && next.buildBookieTotal > 1) {
    next.buildBookieTotal = round2(next.buildBookieTotal * factor);
  }
  if (next.combinedBestPrice != null && next.combinedBestPrice > 1) {
    next.combinedBestPrice = round2(next.combinedBestPrice * factor);
  }
  if (next.bookieTotals) {
    next.bookieTotals = Object.fromEntries(
      Object.entries(next.bookieTotals).map(([k, v]) => [
        k,
        v > 1 ? round2(v * factor) : v,
      ])
    );
  }
  return next;
}

function withSameGameNote(summary: string): string {
  let s = summary;
  if (s.includes(SAME_GAME_SGM_PROXY_NOTE)) {
    s = s.replace(SAME_GAME_SGM_PROXY_NOTE, SAME_GAME_SGM_NOTE);
  }
  if (!s.includes(SAME_GAME_SGM_NOTE)) {
    s = `${s} · ${SAME_GAME_SGM_NOTE}`;
  }
  return s;
}

/**
 * Prefer one leg per game. When two+ share a game, haircut displayed totals/EV
 * inputs and label the SGM note. Only for Main Play / Double Up / Booster / Best Multi.
 */
export function applySameGameCardPricing(
  bet: MultiBet,
  legsById: Map<string, PickLeg>
): MultiBet {
  if (!HAIRCUT_TYPES.has(bet.type)) return bet;
  const legs = bet.legs
    .map((id) => legsById.get(id))
    .filter((l): l is PickLeg => l != null);
  if (legs.length < 2 || !legsShareAGame(legs)) {
    // Strip proxy wording if it somehow appeared without a shared game.
    if (bet.summary.includes(SAME_GAME_SGM_PROXY_NOTE)) {
      return {
        ...bet,
        summary: bet.summary
          .replace(` · ${SAME_GAME_SGM_PROXY_NOTE}`, "")
          .replace(SAME_GAME_SGM_PROXY_NOTE, "")
          .trim(),
      };
    }
    return bet;
  }

  const factor = sameGameHaircutFactor();
  const next = haircutTotals(bet, factor);
  next.summary = withSameGameNote(next.summary);
  return next;
}

export function applySameGameCardPricingToBets(
  bets: MultiBet[],
  picks: PickLeg[]
): MultiBet[] {
  const byId = new Map(picks.map((p) => [p.id, p]));
  return bets.map((b) => applySameGameCardPricing(b, byId));
}
