import type { MultiBet, PickLeg, SlateGame } from "./types.js";
import {
  buildGameSgmCard,
  isGameSgmCard,
  type GameSgmCard,
} from "./game-sgm-builder.js";
import { gameSgmRulesForFilter } from "./games-sgm.js";
import { GAMES_SGM_PRESETS } from "./games-sgm-presets.js";
import {
  combinedModelEv,
  type GamesSgmStyle,
  GAMES_SGM_STYLE_LABELS,
} from "./games-sgm-style.js";
import {
  cardTierForLegs,
  compareCardTiers,
  type CardTier,
} from "./card-tier.js";
import {
  combinedFairAndTakeAt,
  DEFAULT_MIN_EDGE,
} from "./multi-combined.js";
import { overlayForBookie } from "./bookie-edge-pool.js";
import type { CatalogMarketIndex } from "./catalog-index.js";
import { mainPlayLegTierAtBookie } from "./main-play-eligibility.js";

/** Default Games tab band for Best SGM (matches preset default 1.5–4). */
export const BEST_SGM_TAB_ODDS_MIN = GAMES_SGM_PRESETS[0]!.min;
export const BEST_SGM_TAB_ODDS_MAX = GAMES_SGM_PRESETS[0]!.max;

const BEST_SGM_STYLES: GamesSgmStyle[] = ["value", "highProbability"];

export interface BestSgmTabCandidate {
  game: SlateGame;
  card: GameSgmCard;
  style: GamesSgmStyle;
}

export function bestSgmCandidateEv(card: GameSgmCard): number {
  return combinedModelEv(card.legs, card.bestTotal);
}

/** Higher return value => `b` is the better Best SGM candidate. */
export function compareBestSgmCandidates(
  a: BestSgmTabCandidate,
  b: BestSgmTabCandidate
): number {
  const tierA = cardTierForLegs(a.card.legs, a.card.bestBookie);
  const tierB = cardTierForLegs(b.card.legs, b.card.bestBookie);
  const tierCmp = compareCardTiers(tierA, tierB);
  if (tierCmp !== 0) return tierCmp;

  const evA = bestSgmCandidateEv(a.card);
  const evB = bestSgmCandidateEv(b.card);
  if (Math.abs(evA - evB) > 1e-12) return evB > evA ? 1 : -1;

  if (a.card.legs.length !== b.card.legs.length) {
    return a.card.legs.length < b.card.legs.length ? 1 : -1;
  }
  return 0;
}

export interface BestSgmPickBand {
  oddsMin: number;
  oddsMax: number;
  minLegs?: number;
}

export const BEST_SGM_HOME_RANGES = {
  best: { id: "best", label: "Best", oddsMin: BEST_SGM_TAB_ODDS_MIN, oddsMax: BEST_SGM_TAB_ODDS_MAX, minLegs: 2 },
  mid: { id: "mid", label: "$4–8", oddsMin: 4, oddsMax: 8, minLegs: 2 },
  high: { id: "high", label: "$7–15 (3+ legs)", oddsMin: 7, oddsMax: 15, minLegs: 3 },
} as const;

export type BestSgmHomeRangeId = keyof typeof BEST_SGM_HOME_RANGES;

export function collectBestSgmTabCandidates(
  slate: SlateGame[],
  picks: PickLeg[],
  minEdgeFraction = DEFAULT_MIN_EDGE,
  catalog?: PickLeg[],
  band: BestSgmPickBand = {
    oddsMin: BEST_SGM_TAB_ODDS_MIN,
    oddsMax: BEST_SGM_TAB_ODDS_MAX,
    minLegs: 2,
  }
): BestSgmTabCandidate[] {
  const pool = catalog ?? picks;
  const out: BestSgmTabCandidate[] = [];
  const minLegs = band.minLegs ?? 2;
  for (const game of slate) {
    for (const style of BEST_SGM_STYLES) {
      const rules = gameSgmRulesForFilter(
        band.oddsMin,
        band.oddsMax,
        false,
        style
      );
      const built = buildGameSgmCard(
        game,
        picks,
        band.oddsMin,
        band.oddsMax,
        minEdgeFraction,
        pool,
        rules
      );
      if (
        isGameSgmCard(built) &&
        built.legs.length >= minLegs &&
        built.legs.every((l) => mainPlayLegTierAtBookie(l, built.bestBookie, "bronze"))
      ) {
        out.push({ game, card: built, style });
      }
    }
  }
  return out;
}

export function pickBestSgmFromTab(
  slate: SlateGame[],
  picks: PickLeg[],
  minEdgeFraction = DEFAULT_MIN_EDGE,
  catalog?: PickLeg[],
  band?: BestSgmPickBand
): BestSgmTabCandidate | null {
  let best: BestSgmTabCandidate | null = null;
  for (const cand of collectBestSgmTabCandidates(
    slate,
    picks,
    minEdgeFraction,
    catalog,
    band
  )) {
    if (!best || compareBestSgmCandidates(best, cand) > 0) best = cand;
  }
  return best;
}

export function bestSgmGameIdFromMulti(
  multi: MultiBet | undefined,
  picksById: Map<string, PickLeg>
): string | null {
  if (!multi?.legs.length) return null;
  const leg = picksById.get(multi.legs[0]!);
  return leg?.gameId ?? null;
}

export function gameSgmCardMatchesBestSgm(
  card: GameSgmCard,
  multi: MultiBet | undefined
): boolean {
  if (!multi?.legs.length || card.legs.length !== multi.legs.length) return false;
  const want = new Set(multi.legs);
  return card.legs.every((l) => want.has(l.id));
}

export function buildBestSgmMultiFromTab(
  slate: SlateGame[],
  picks: PickLeg[],
  minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): { bet: MultiBet | null; reason: string; picked: BestSgmTabCandidate | null } {
  const picked = pickBestSgmFromTab(slate, picks, minEdgeFraction, catalog);
  if (!picked) {
    const n = collectBestSgmTabCandidates(
      slate,
      picks,
      minEdgeFraction,
      catalog
    ).length;
    return {
      bet: null,
      reason: `No tab SGM candidate at ${BEST_SGM_TAB_ODDS_MIN}–${BEST_SGM_TAB_ODDS_MAX} (Value + High probability; ${slate.length} games, ${n} built)`,
      picked: null,
    };
  }

  const { card } = picked;
  const p = card.legs.reduce((acc, l) => acc * l.probability, 1);
  const { fair, takeAt } = combinedFairAndTakeAt(card.legs, minEdgeFraction);
  const tier: CardTier | null = cardTierForLegs(card.legs, card.bestBookie);
  const styleLabel = GAMES_SGM_STYLE_LABELS[picked.style];
  const short = `${picked.game.awayTeam.split(" ").pop()} @ ${picked.game.homeTeam.split(" ").pop()}`;

  return {
    picked,
    bet: {
      type: "boostSgm",
      label: "Best SGM",
      legs: card.legs.map((l) => l.id),
      combinedProbability: p,
      combinedFairPrice: fair,
      combinedTakeAt: takeAt,
      ...overlayForBookie(card.legs, card.bestBookie, catalog, index),
      ...(tier ? { cardTier: tier } : {}),
      summary: `${short} · ${styleLabel} · bookie total $${BEST_SGM_TAB_ODDS_MIN}–${BEST_SGM_TAB_ODDS_MAX}`,
    },
    reason: "",
  };
}