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
import { asBookieLeg, overlayForBookie } from "./bookie-edge-pool.js";
import { CARD_FEED_BOOKIES } from "./card-bookie.js";
import type { CatalogMarketIndex } from "./catalog-index.js";
import { multiHasClash, sameGameLegsCompete } from "./clash.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import { qualifiesCrossBoostLeg } from "./main-play-eligibility.js";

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
      if (isGameSgmCard(built) && built.legs.length >= minLegs) {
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
  const ranked = [...collectBestSgmTabCandidates(
    slate,
    picks,
    minEdgeFraction,
    catalog,
    band
  )].sort((a, b) => compareBestSgmCandidates(a, b));
  for (const cand of ranked) {
    if (!multiHasClash(cand.card.legs)) return cand;
  }
  return null;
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

function angleLeg(leg: PickLeg): boolean {
  return playbookPlayFromLeg(leg) != null || (leg.tags ?? []).includes(R1_RATE_TAG);
}

function angleComboCompetes(legs: PickLeg[]): boolean {
  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) {
      if (sameGameLegsCompete(legs[i]!, legs[j]!)) return true;
    }
  }
  return multiHasClash(legs);
}

/** 2–3 non-competing angle legs in one game, priced at one bookie. */
function angleBestSgm(
  slate: SlateGame[],
  picks: PickLeg[],
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  minEdgeFraction: number
): { bet: MultiBet; reason: string; picked: BestSgmTabCandidate | null } | null {
  let best: { legs: PickLeg[]; bookie: string; total: number; game: SlateGame } | null = null;
  for (const game of slate) {
    const pool = picks.filter((leg) => leg.gameId === game.id && angleLeg(leg));
    for (const bookie of CARD_FEED_BOOKIES) {
      const priced = pool
        .filter((leg) => qualifiesCrossBoostLeg(leg, bookie))
        .map((leg) => asBookieLeg(leg, bookie, catalog, index))
        .filter((leg): leg is PickLeg => leg != null)
        .slice(0, 8);
      for (let i = 0; i < priced.length; i++) {
        for (let j = i + 1; j < priced.length; j++) {
          const sets: PickLeg[][] = [[priced[i]!, priced[j]!]];
          for (let k = j + 1; k < priced.length; k++) {
            sets.push([priced[i]!, priced[j]!, priced[k]!]);
          }
          for (const chosen of sets) {
            if (angleComboCompetes(chosen)) continue;
            const total = chosen.reduce((acc, leg) => acc * (leg.bestPrice ?? 1), 1);
            if (total + 1e-9 < 2 || total > 15) continue;
            if (!best || chosen.length > best.legs.length || (chosen.length === best.legs.length && total > best.total)) {
              best = { legs: chosen, bookie, total, game };
            }
          }
        }
      }
    }
  }
  if (!best) return null;
  const p = best.legs.reduce((acc, leg) => acc * leg.probability, 1);
  const { fair, takeAt } = combinedFairAndTakeAt(best.legs, minEdgeFraction);
  const away = best.game.awayTeam.split(" ").pop();
  const home = best.game.homeTeam.split(" ").pop();
  const band =
    best.total <= BEST_SGM_TAB_ODDS_MAX
      ? `${BEST_SGM_TAB_ODDS_MIN}–${BEST_SGM_TAB_ODDS_MAX}`
      : best.total <= 8
        ? "$4–8"
        : "$7–15";
  return {
    picked: null,
    reason: "",
    bet: {
      type: "boostSgm",
      label: "Best Multi",
      legs: best.legs.map((leg) => leg.id),
      combinedProbability: p,
      combinedFairPrice: fair,
      combinedTakeAt: takeAt,
      ...overlayForBookie(best.legs, best.bookie, catalog, index),
      summary: `${away} @ ${home} · angle legs · bookie total ${band}`,
    },
  };
}

export function buildBestSgmMultiFromTab(
  slate: SlateGame[],
  picks: PickLeg[],
  minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): { bet: MultiBet | null; reason: string; picked: BestSgmTabCandidate | null } {
  const picked = pickBestSgmFromTab(slate, picks, minEdgeFraction, catalog);
  const angleBet = picked ? null : angleBestSgm(slate, picks, catalog, index, minEdgeFraction);
  if (angleBet) return angleBet;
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
      label: "Best Multi",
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