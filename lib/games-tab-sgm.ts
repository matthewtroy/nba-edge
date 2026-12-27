import type { PickLeg } from "./types.js";
import { sameGameSgmHasClash } from "./clash.js";
import {
  qualifiesSgmMainPlayRulesLeg,
  sgmComboHasUsageClash,
} from "./sgm-builder-eligibility.js";
import { pickSameGameLegSubsetResolved } from "./same-game-leg-resolve.js";
import { combinedPriceForBookieWithCatalog } from "./single-bookie.js";
import { legMeetsBookieEdge, asBookieLeg } from "./bookie-edge-pool.js";
import {
  isSgmMainLine,
  qualifiesCrossBoostLeg,
  qualifiesGamesTabPoolLeg,
} from "./main-play-eligibility.js";
import { legPassesNearLineCardRungLimit } from "./playbook/near-line-card-rung-limits.js";
import { passesFormGuard } from "./form-guard.js";
import { hasValueAtBookie } from "./value-at-bookie.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { legEdgeDecimal } from "./same-game-sgm-search.js";
import {
  ROUGHIE_LEG_MAX,
  ROUGHIE_LEG_MIN,
  ROUGHIE_MAX_LEGS,
  ROUGHIE_MAX_ROUGHIE_LEGS,
  ROUGHIE_MIN_LEGS,
  ROUGHIE_NORMAL_MAX,
  ROUGHIE_NORMAL_MIN,
  bookieHighProbMeetsFair,
} from "./pricing-config.js";
import { legHasSupportiveReason } from "./picks-supportive-filter.js";
import { isSupportiveReason } from "./leg-reason-supportive.js";
import {
  comboMeetsUnderTwoCap,
  combinedModelEv,
  valueSgmComboScore,
  qualifiesStyleSgmLeg,
  qualifiesValueStyleSgmLeg,
  qualifiesValueSgmStructureLeg,
  sortValueSgmComboPool,
  type GamesSgmStyle,
  type SgmStyleBandRules,
  sgmAngleValueComboScore,
} from "./games-sgm-style.js";

export const GAMES_TAB_MIN_LEG_PRICE = 1.3;
export const GAMES_TAB_MIN_LEGS = 2;
export const GAMES_TAB_MAX_LEGS = 6;

export interface GamesTabSgmLegRules {
  minLegPrice: number;
  maxLegPrice?: number;
  minLegs: number;
  maxLegs: number;
  roughie?: boolean;
  maxRoughieLegs?: number;
  normalMin?: number;
  normalMax?: number;
  style?: GamesSgmStyle;
  maxUnderTwo?: number;
  oddsBandMin?: number;
  oddsBandMax?: number;
}

export const GAMES_TAB_SGM_RULES: GamesTabSgmLegRules = {
  minLegPrice: GAMES_TAB_MIN_LEG_PRICE,
  minLegs: GAMES_TAB_MIN_LEGS,
  maxLegs: GAMES_TAB_MAX_LEGS,
};

export const ROUGHIE_SGM_RULES: GamesTabSgmLegRules = {
  minLegPrice: ROUGHIE_NORMAL_MIN,
  minLegs: ROUGHIE_MIN_LEGS,
  maxLegs: ROUGHIE_MAX_LEGS,
  maxRoughieLegs: ROUGHIE_MAX_ROUGHIE_LEGS,
  normalMin: ROUGHIE_NORMAL_MIN,
  normalMax: ROUGHIE_NORMAL_MAX,
  roughie: true,
};
function combinedProb(legs: PickLeg[]): number {
  return legs.reduce((acc, l) => acc * l.probability, 1);
}

function totalInBand(total: number, min: number, max: number): boolean {
  if (!Number.isFinite(max)) return total >= min;
  return total >= min && total <= max;
}

function legHasRealReasons(leg: PickLeg): boolean {
  if (leg.market.startsWith("q1")) return true;
  const explicit = (leg.reasons ?? []).some((r) => isSupportiveReason(r, leg));
  if (explicit) return true;
  return (leg.reasons ?? []).length > 0 ? false : legHasSupportiveReason(leg);
}

function legBookiePrice(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[]
): number | null {
  const priced = asBookieLeg(leg, bookie, catalog);
  const price = priced?.bestPrice;
  return price != null && price > 0 ? price : null;
}

function roughieLegBand(price: number): "roughie" | "normal" | null {
  if (price >= ROUGHIE_LEG_MIN && price <= ROUGHIE_LEG_MAX) return "roughie";
  if (price >= ROUGHIE_NORMAL_MIN && price < ROUGHIE_LEG_MIN) return "normal";
  return null;
}

function roughieMixedComboValid(
  chosen: PickLeg[],
  bookie: string,
  catalog: PickLeg[],
  rules: GamesTabSgmLegRules
): boolean {
  if (!rules.roughie) return true;
  let roughieCount = 0;
  for (const leg of chosen) {
    const price = legBookiePrice(leg, bookie, catalog);
    if (price == null) return false;
    const band = roughieLegBand(price);
    if (!band) return false;
    if (band === "roughie") roughieCount += 1;
  }
  const maxRough = rules.maxRoughieLegs ?? ROUGHIE_MAX_ROUGHIE_LEGS;
  const normalCount = chosen.length - roughieCount;
  return (
    roughieCount >= 1 &&
    roughieCount <= maxRough &&
    normalCount >= 1
  );
}

function roughieLegPriceQualifies(
  price: number,
  rules: GamesTabSgmLegRules
): boolean {
  if (price < (rules.normalMin ?? ROUGHIE_NORMAL_MIN)) return false;
  if (price > ROUGHIE_LEG_MAX) return false;
  if (price >= ROUGHIE_LEG_MIN) return true;
  const normalMax = rules.normalMax ?? ROUGHIE_NORMAL_MAX;
  return price <= normalMax;
}

export function qualifiesGamesTabStructure(
  leg: PickLeg,
  bookie: string,
  roughie: boolean,
  rules?: Pick<GamesTabSgmLegRules, "style" | "maxLegPrice" | "minLegPrice">,
  catalog?: PickLeg[]
): boolean {
  if (!passesFormGuard(leg)) return false;
  if (!leg.starterEligible) return false;
  if (!isSgmMainLine(leg.market, leg.line)) return false;
  if (roughie) return true;
  if (rules?.style === "value" && rules.maxLegPrice != null) {
    return qualifiesValueSgmStructureLeg(
      leg,
      bookie,
      catalog,
      rules.maxLegPrice,
      rules.minLegPrice
    );
  }
  return qualifiesGamesTabPoolLeg(leg, bookie);
}

export function qualifiesGamesTabSgmLeg(
  leg: PickLeg,
  bookie: string,
  minEdgeFraction: number,
  catalog?: PickLeg[],
  rules: GamesTabSgmLegRules = GAMES_TAB_SGM_RULES
): boolean {
  const pool = catalog ?? [leg];
  if (
    !qualifiesGamesTabStructure(leg, bookie, rules.roughie === true, rules, pool)
  )
    return false;
  const priced = asBookieLeg(leg, bookie, pool);
  if (!priced) return false;
  const nearLineOk = legPassesNearLineCardRungLimit(
    priced,
    "longshotPerGameSgm",
    bookie,
    pool
  );
  const price = priced.bestPrice ?? 0;
  if (rules.roughie) {
    if (!roughieLegPriceQualifies(price, rules)) return false;
    if (!legHasRealReasons(leg)) return false;
    return nearLineOk && hasValueAtBookie(leg, bookie);
  }
  if (price < rules.minLegPrice) return false;
  if (rules.maxLegPrice != null && price > rules.maxLegPrice) return false;
  if (rules.style === "value") {
    return (
      nearLineOk &&
      qualifiesSgmMainPlayRulesLeg(leg, bookie, pool) &&
      qualifiesValueStyleSgmLeg(leg, bookie, pool)
    );
  }
  if (rules.style) {
    return (
      nearLineOk &&
      qualifiesSgmMainPlayRulesLeg(leg, bookie, pool) &&
      qualifiesStyleSgmLeg(leg, bookie, rules.style, pool)
    );
  }
  if (legMeetsBookieEdge(leg, bookie, minEdgeFraction)) return nearLineOk;
  return (
    nearLineOk && bookieHighProbMeetsFair(price, edgeFairPrice(leg), leg.probability)
  );
}

export function gamesTabRulesForStyle(
  base: GamesTabSgmLegRules,
  band: SgmStyleBandRules,
  style: GamesSgmStyle,
  oddsMin?: number,
  oddsMax?: number,
  valueMaxLegPrice?: number
): GamesTabSgmLegRules {
  return {
    ...base,
    style,
    minLegs: band.minLegs,
    maxLegs: band.maxLegs,
    maxUnderTwo: band.maxUnderTwo,
    ...(oddsMin != null ? { oddsBandMin: oddsMin } : {}),
    ...(oddsMax != null ? { oddsBandMax: oddsMax } : {}),
  ...(style === "value" && valueMaxLegPrice != null
      ? { maxLegPrice: valueMaxLegPrice }
      : {}),
  };
}

function styleComboBetter(
  rules: GamesTabSgmLegRules,
  next: { legs: PickLeg[]; p: number; total: number },
  best: { legs: PickLeg[]; p: number; total: number },
  bookie: string,
  catalog: PickLeg[]
): boolean {
  if (rules.style === "highProbability") {
    if (next.p > best.p + 1e-12) return true;
    if (next.p + 1e-12 < best.p) return false;
    return next.legs.length < best.legs.length;
  }
  if (rules.style === "value") {
    const bandMin = rules.oddsBandMin ?? 0;
    const score = (legs: PickLeg[], total: number) =>
      sgmAngleValueComboScore(legs, total, bookie, catalog, bandMin);
    const evN = score(next.legs, next.total);
    const evB = score(best.legs, best.total);
    if (evN > evB + 1e-12) return true;
    if (evN + 1e-12 < evB) return false;
    if (next.legs.length !== best.legs.length) {
      return next.legs.length < best.legs.length;
    }
    if (bandMin >= 20 && next.total + 1e-9 < best.total) return true;
    if (bandMin >= 20 && next.total > best.total + 1e-9) return false;
    return false;
  }
  return false;
}

export function pickBestGamesTabSgmCombo(
  pool: PickLeg[],
  bookie: string,
  catalog: PickLeg[],
  oddsMin: number,
  oddsMax: number,
  rules: GamesTabSgmLegRules = GAMES_TAB_SGM_RULES
): { legs: PickLeg[]; p: number; total: number; edge: number; valueCount: number } | null {
  if (pool.length < rules.minLegs) return null;

  const searchPool =
    rules.style === "value"
      ? sortValueSgmComboPool(pool, bookie, catalog)
      : pool;

  let best: {
    legs: PickLeg[];
    p: number;
    total: number;
    edge: number;
    valueCount: number;
  } | null = null;

  function dfs(start: number, chosen: PickLeg[]) {
    if (chosen.length >= rules.minLegs && chosen.length <= rules.maxLegs) {
      const total =
        combinedPriceForBookieWithCatalog(chosen, bookie, catalog) ?? 0;
      const underTwoOk =
        rules.maxUnderTwo == null ||
        comboMeetsUnderTwoCap(chosen, bookie, catalog, rules.maxUnderTwo);
      if (
        totalInBand(total, oddsMin, oddsMax) &&
        !sameGameSgmHasClash(chosen) &&
        (!rules.style || rules.roughie
          ? true
          : !sgmComboHasUsageClash(chosen)) &&
        roughieMixedComboValid(chosen, bookie, catalog, rules) &&
        underTwoOk
      ) {
        const p = combinedProb(chosen);
        const edge = chosen.reduce((s, l) => s + legEdgeDecimal(l), 0);
        const valueCount = chosen.filter((l) =>
          hasValueAtBookie(l, bookie)
        ).length;
        const candidate = { legs: [...chosen], p, total, edge, valueCount };
        if (
          !best ||
          (rules.style
            ? styleComboBetter(rules, candidate, best, bookie, catalog)
            : p > best.p ||
              (Math.abs(p - best.p) < 1e-9 && valueCount > best.valueCount) ||
              (Math.abs(p - best.p) < 1e-9 &&
                valueCount === best.valueCount &&
                edge > best.edge) ||
              (Math.abs(p - best.p) < 1e-9 &&
                valueCount === best.valueCount &&
                Math.abs(edge - best.edge) < 1e-9 &&
                total > best.total))
        ) {
          best = candidate;
        }
      }
    }
    if (chosen.length >= rules.maxLegs) return;
    for (let i = start; i < searchPool.length; i++) {
      const next = [...chosen, searchPool[i]];
      if (sameGameSgmHasClash(next)) continue;
      if (rules.style && !rules.roughie && sgmComboHasUsageClash(next)) continue;
      dfs(i + 1, next);
    }
  }
  dfs(0, []);

  if (!best && searchPool.length >= rules.minLegs) {
    const resolved = pickSameGameLegSubsetResolved(
      searchPool,
      rules.minLegs,
      rules.maxLegs,
      rules.minLegPrice
    );
    if (resolved) {
      const total =
        combinedPriceForBookieWithCatalog(resolved, bookie, catalog) ?? 0;
      const underTwoOk =
        rules.maxUnderTwo == null ||
        comboMeetsUnderTwoCap(resolved, bookie, catalog, rules.maxUnderTwo);
      if (
        totalInBand(total, oddsMin, oddsMax) &&
        roughieMixedComboValid(resolved, bookie, catalog, rules) &&
        underTwoOk
      ) {
        const p = combinedProb(resolved);
        const edge = resolved.reduce((s, l) => s + legEdgeDecimal(l), 0);
        const valueCount = resolved.filter((l) => hasValueAtBookie(l, bookie))
          .length;
        best = { legs: resolved, p, total, edge, valueCount };
      }
    }
  }

  return best;
}

export function plainEnglishGamesSgmReason(
  gameLabel: string,
  bandLabel: string,
  eligibleCount: number,
  inBandAttempts: number,
  rules: GamesTabSgmLegRules = GAMES_TAB_SGM_RULES
): string {
  if (eligibleCount < rules.minLegs) {
    if (!rules.roughie) {
      const need = rules.minLegs;
      const legWord = eligibleCount === 1 ? "leg is" : "legs are";
      return `${gameLabel}: Only ${eligibleCount} ${legWord} paying fair or better at one bookie (need ${need}).`;
    }
    const legBand = `Roughie mix (normal $${rules.normalMin ?? ROUGHIE_NORMAL_MIN}–$${rules.normalMax ?? ROUGHIE_NORMAL_MAX}, up to ${rules.maxRoughieLegs ?? ROUGHIE_MAX_ROUGHIE_LEGS} legs $${ROUGHIE_LEG_MIN}–$${ROUGHIE_LEG_MAX})`;
    return `${gameLabel}: not enough starter legs priced for ${legBand}.`;
  }
  if (inBandAttempts === 0) {
    return `${gameLabel}: nothing fits ${bandLabel} after form and clash rules.`;
  }
  return `${gameLabel}: no ${rules.minLegs}–${rules.maxLegs}-leg combo in ${bandLabel}.`;
}

export function crossGameExcludedReason(
  gameLabel: string,
  bookie: string,
  eligible: number
): string {
  if (eligible < 1) {
    return `Not offered: ${gameLabel}`;
  }
  return `${gameLabel}: no qualifying legs @ ${bookie} (${eligible} in pool).`;
}

export function crossGameExcludedNoBronze(gameLabel: string, bookie: string): string {
  return `${gameLabel}: no Bronze+ leg @ ${bookie}`;
}