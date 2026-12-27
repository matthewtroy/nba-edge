import type {
  PickLeg,
  MultiBet,
  MultiType,
  MultiNotBuilt,
  PlayerGameLog,
  InjuryEntry,
} from "./types.js";
import { priorityAngleCount } from "./priority-angles.js";
import { q1MultiBlendP } from "./q1-multi-probability.js";
import {
  q1LegDropReason,
  q1MultiMinFair,
  q1MultiMinGames,
  q1MultiMinMinutes,
  q1MultiHitGapPp,
  passesQ1MultiHitGapForSlate,
} from "./q1-multi-thresholds.js";
import {
  buildContingentLegIndex,
  contingentBlendedMeetsCardPrice,
  stampContingentOnMulti,
  type ContingentLegMeta,
} from "./contingent-card-build.js";
import { nearestPricedRung } from "./nearest-bookie-line.js";
import {
  bookiePriceFromOfferedMap,
  offeredBookiePrices,
} from "./offered-bookie-lines.js";
import {
  pickBestSameGameSgmCombo,
  pickBestCrossGameLegPair,
  pickCrossGameLegsForGame,
  CROSS_SGM_MIN_GAMES,
  CROSS_SGM_MAX_LEGS,
  CROSS_LEGS_PER_GAME,
  SGM_MIN_LEG_PRICE,
} from "./same-game-sgm-search.js";
import {
  crossGameStructuralLeg,
  crossGameHasBookieCoverage,
  qualifiesCrossGameSgmLeg,
  priceCrossGameLegAtBookie,
} from "./cross-game-sgm-leg.js";
import {
  qualifiesGamesTabSgmLeg,
  crossGameExcludedReason,
} from "./games-tab-sgm.js";
import type { CrossGameSgmGroup, SlateGame } from "./types.js";
import { crossGameMultiHasClash, legsClash, multiHasClash, sameGameLegsCompete } from "./clash.js";
import {
  applySameGameCardPricingToBets,
  distinctGameCount,
} from "./same-game-haircut.js";
import { isMainPlayStatLine } from "./starter-eligibility.js";
import {
  cappedStarterProductionOk,
  clearsMinutesFloor,
} from "./capped-starter-minutes.js";
import {
  qualifiesCrossBoostLeg,
  qualifiesMainPlayPoolLeg,
} from "./main-play-eligibility.js";
import {
  builderLegHasAntiBet,
  builderLegHasMyBookiePrice,
  compareCardBuilderLegs,
  qualifiesCardBuilderLeg,
} from "./builder-leg-eligibility.js";
import { legBookiePriceInBand } from "./leg-bookie-band.js";
import { passesFormGuard } from "./form-guard.js";
import {
  enforceExposureCapWithDrops,
  playerNamesOnMulti,
} from "./exposure.js";
import { bestFeedMultiQuote, CARD_FEED_BOOKIES } from "./card-bookie.js";
import { duplicateCappedPlayer } from "./r1-rate.js";
import {
  asBookieLeg,
  asBookieLegOnDemand,
  bookiesByCoverage,
  overlayForBookie,
} from "./bookie-edge-pool.js";
import {
  buildCatalogMarketIndex,
  ladderForPlayerMarket,
  type CatalogMarketIndex,
} from "./catalog-index.js";
import { pushMultiBuildTrace, resetMultiBuildTraces } from "./multi-build-trace.js";
import { combinedPriceForBookie, legPriceAtBookie } from "./single-bookie.js";
import { multiBookieTotals } from "./bookie-totals.js";
import { multiClashSummary } from "./clash.js";
import { buildMarketRungCache, gateMulti } from "./multi-gate.js";
import {
  formatGateRejectionSummary,
  pickFirstGatedMulti,
} from "./multi-gate-pick.js";
import { slateMatchupAbbrev } from "./team-abbrev.js";
import { bookieMarketLabel } from "./market-label.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import { legHasSupportiveReason } from "./picks-supportive-filter.js";
import { logMultiBuildSummary } from "./multi-filter-log.js";
import {
  countQ1MultiFilters,
  formatQ1MultiFilterCounts,
} from "./q1-multi-filter-counts.js";
import {
  combinedFairAndTakeAt,
  DEFAULT_MIN_EDGE,
} from "./multi-combined.js";
import {
  MAIN_PLAY_COMBINED_MIN,
  MAIN_PLAY_COMBINED_MAX,
  BOOSTER_MAX_LEGS,
  BOOSTER_COMBINED_MAX,
  compareMainPlayCandidates,
  DOUBLE_UP_MIN,
  DOUBLE_UP_MAX,
  DOUBLE_UP_EXTRA_LEG_PP,
  requiredEdge,
  actualEdgeFraction,
  edgeSurplus,
  formatEdgeShortfall,
  officialStakeUnits,
} from "./pricing-config.js";
import { legHasNegativeRoleRisk } from "./role-risk.js";
import { computeLegStrength } from "./leg-strength.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { logHeap } from "./process-heap.js";
import { hasValueAtBookie } from "./value-at-bookie.js";
import { cardTierForLegs, compareCardTiers, type CardTier } from "./card-tier.js";
import { buildBestSgmMultiFromTab } from "./best-sgm-picker.js";
import { dedupeQ1Multis } from "./multis-q1-dedupe.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import {
  buildAngleFirstContext,
  getAngleFirstContext,
  qualifiesOfficialAngleLeg,
  setAngleFirstContext,
  sortLegsAngleFirst,
} from "./angle-first-official.js";
import { angleFirstOfficialEnabled } from "./angle-first-config.js";
import {
  PLAYBOOK_MAIN_LEGS_MAX,
  PLAYBOOK_MAIN_LEGS_MIN,
  PLAYBOOK_MAIN_COMBINED_MIN,
  PLAYBOOK_MAIN_COMBINED_MAX,
  qualifiesPlaybookMainLeg,
  qualifiesPlaybookMainStructural,
  qualifiesPlaybookOfficialLeg,
  qualifiesPlaybookDoubleUpStructural,
  sortPlaybookOfficialLegs,
  LONGSHOT_LEG_PRICE_MAX,
  LONGSHOT_LEG_PRICE_MIN,
  LONGSHOT_MIN_CALIBRATED_EDGE,
} from "./playbook-official-eligibility.js";
import { playbookGuardrailOk } from "./playbook/guardrails.js";
import {
  gateLineViolation,
  mainPlayStructuralOk,
} from "./main-play-eligibility.js";
import {
  compareMainPlaySlateLegs,
  maxMainPlayLegsPerTeam,
  MAIN_PLAY_SLATE_LEG_MIN,
  MAIN_PLAY_SLATE_FILL_MAX,
  qualifiesMainPlaySlateLeg,
  type MainPlaySlateContext,
} from "./main-play-slate-builder.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import {
  isMainPlayValueFillLeg,
  isQualifyingMainPlayAngleLeg,
  mainPlayAngleRankKey,
} from "./main-play-angle-lift.js";
import { mainPlayBuildBookieRank } from "./main-play-build-rank.js";
import {
  mainPlayEvValueRank,
  qualifiesDoubleUpEvValueFill,
  qualifiesMainPlayEvValueFill,
  stampValueFillTag,
} from "./main-play-ev-value-fill.js";
import { compareMainPlayPreference } from "./main-play-preference.js";
import {
  PLAYBOOK_OFFICIAL_PRICE_MAX,
  PLAYBOOK_OFFICIAL_PRICE_MIN,
  playbookOfficialLegInBand,
} from "./playbook-official-eligibility.js";
import { siblingRungs } from "./leg-rungs.js";
import {
  builderRungContextFromAngleFirst,
  passesBuilderRungGates,
  pruneOneLegPerTeam,
  qualifiesOfficialLegWithRungGates,
  legPassesBuilderRungPickGates,
  selectBuilderRungAtBookie,
  selectNextValidBuilderRungAtBookie,
} from "./playbook/builder-rung-gates.js";
import { legPassesNearLineCardRungLimit } from "./playbook/near-line-card-rung-limits.js";
import { compareStrongestBuildBookie } from "./build-bookie-selection.js";

function mainPlayNearLineOk(
  leg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex
) {
  return legPassesNearLineCardRungLimit(leg, "mainPlayDoubleUp", bookie, catalog, index);
}

export interface MultiBuildResult {
  bets: MultiBet[];
  notBuilt: MultiNotBuilt[];
  gateViolations: string[];
  mainPlayConfluenceRelaxed?: boolean;
}

export const MIN_LEG_FAIR = 1.3;

let multiMinEdge = DEFAULT_MIN_EDGE;

function combinedPrice(legs: PickLeg[]): {
  p: number;
  fair: number;
  takeAt: number;
} {
  return combinedFairAndTakeAt(legs, multiMinEdge);
}

function legMeetsTakeAt(leg: PickLeg): boolean {
  return leg.bestPrice != null && leg.bestPrice >= leg.takeAt;
}

function comboProduct(legs: PickLeg[], bookie?: string): number {
  if (bookie) {
    return combinedPriceForBookie(legs, bookie) ?? 0;
  }
  return combinedBetPrice(legs);
}

function combinedProb(legs: PickLeg[]): number {
  return legs.reduce((acc, l) => acc * l.probability, 1);
}

function betterBookiePick(
  current: { p: number; total: number } | null,
  p: number,
  total: number
): boolean {
  if (!current) return true;
  if (Math.abs(p - current.p) > 1e-9) return p > current.p;
  return total > current.total;
}

export function combinedBetPrice(legs: PickLeg[]): number {
  if (legs.length > 0 && legs.every((l) => legMeetsTakeAt(l))) {
    return Math.round(legs.reduce((acc, l) => acc * (l.bestPrice ?? 1), 1) * 100) / 100;
  }
  return Math.round(legs.reduce((acc, l) => acc * l.takeAt, 1) * 100) / 100;
}

const NO_AU_MULTI = "No valid multi at any AU bookie (edge + clash + range)";

function singleBookieOverlay(legs: PickLeg[]): {
  bestBookie: string;
  bestBookieTotal: number;
  bookieTotals: Record<string, number>;
} | null {
  const pricedLegs = legs.map((l) =>
    l.bookiePrices && Object.keys(l.bookiePrices).length
      ? l
      : l.bestPrice != null && l.bestBookie
        ? { ...l, bookiePrices: { [l.bestBookie]: l.bestPrice } }
        : l
  );
  const bookieTotals = multiBookieTotals(pricedLegs) as Record<string, number>;
  const feed = bestFeedMultiQuote(pricedLegs);
  if (!feed) return null;
  return {
    bookieTotals,
    bestBookie: feed.bookie,
    bestBookieTotal: feed.total,
  };
}

function legEdge(leg: PickLeg): number {
  if (leg.bestPrice == null) return 0;
  return leg.bestPrice - leg.takeAt;
}

function injuryBoostScore(leg: PickLeg): number {
  return leg.reasons.some(
    (r) => r.type === "injury" || isInjuryRedistributionReason(r.text)
  )
    ? 1
    : 0;
}

function last10HitsAtLine(leg: PickLeg): number {
  return (leg.recentTenVsLine ?? []).filter((t) => t === "hit").length;
}

function last5HitsAtLine(leg: PickLeg): number {
  return (leg.recentVsLine ?? []).filter((t) => t === "hit").length;
}

function hasCheckNews(leg: PickLeg): boolean {
  return leg.tags.includes("Check news");
}

function isCoreMarket(market: string): boolean {
  return market === "pts" || market === "reb" || market === "ast";
}

function threesCount(legs: PickLeg[]): number {
  return legs.filter((l) => l.market === "3pm").length;
}

function legStrengthFromSignals(leg: PickLeg): number {
  const raw = leg.signals?.context?.angleStrength;
  const n = raw != null ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : 0;
}

function mainPlayRankScore(legs: PickLeg[], bookie: string): number {
  const total = comboProduct(legs, bookie);
  return mainPlayBuildBookieRank(legs, total, bookie);
}

function sortMainPlayPoolLegs(a: PickLeg, b: PickLeg): number {
  const pref = compareMainPlayPreference(a, b, a.bestBookie ?? undefined);
  if (pref !== 0) return pref;
  const angleA = isQualifyingMainPlayAngleLeg(a) ? 1 : 0;
  const angleB = isQualifyingMainPlayAngleLeg(b) ? 1 : 0;
  if (angleB !== angleA) return angleB - angleA;
  if (angleA && angleB) {
    const lift = mainPlayAngleRankKey(b) - mainPlayAngleRankKey(a);
    if (Math.abs(lift) > 1e-12) return lift;
  }
  if (!angleA && !angleB) {
    const evB = mainPlayEvValueRank(b, b.bestBookie ?? undefined);
    const evA = mainPlayEvValueRank(a, a.bestBookie ?? undefined);
    if (Math.abs(evB - evA) > 1e-12) return evB - evA;
  }
  const fairA = edgeFairPrice(a);
  const fairB = edgeFairPrice(b);
  const pvA = fairA > 1 ? (a.bestPrice ?? 0) / fairA : 0;
  const pvB = fairB > 1 ? (b.bestPrice ?? 0) / fairB : 0;
  if (Math.abs(pvB - pvA) > 1e-12) return pvB - pvA;
  return sortLegsForSelection(a, b);
}

/** Value-fill (+EV stat line or DD/TD): never an angle. */
function qualifiesMainPlayValueFillLeg(leg: PickLeg, bookie?: string): boolean {
  if (qualifiesMainPlayEvValueFill(leg, bookie)) return true;
  if (!isMainPlayValueFillLeg(leg)) return false;
  if (leg.tags.includes("Check news")) return false;
  if (leg.market !== "dd" && leg.market !== "td") return false;
  if (!(leg.starter === true || leg.starterEligible === true)) return false;
  if (!playbookOfficialLegInBand(leg, bookie)) return false;
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  if (price == null || price <= 1) return false;
  return price + 1e-9 >= edgeFairPrice(leg) * 1.08;
}

export function sortLegsForSelection(a: PickLeg, b: PickLeg): number {
  const priority = priorityAngleCount([b]) - priorityAngleCount([a]);
  if (priority !== 0) return priority;
  const ctx = getAngleFirstContext();
  const strengthCmp = compareCardBuilderLegs(a, b, a.bestBookie ?? undefined, { ctx });
  if (strengthCmp !== 0) return strengthCmp;
  const str = legStrengthFromSignals(b) - legStrengthFromSignals(a);
  if (str !== 0) return str;
  const pb = sortPlaybookOfficialLegs(a, b);
  if (pb !== 0) return pb;
  if (angleFirstOfficialEnabled() && ctx) {
    const angleCmp = sortLegsAngleFirst(a, b, ctx);
    if (angleCmp !== 0) return angleCmp;
  }
  const inj = injuryBoostScore(b) - injuryBoostScore(a);
  if (inj !== 0) return inj;
  const l10 = last10HitsAtLine(b) - last10HitsAtLine(a);
  if (l10 !== 0) return l10;
  if (b.probability !== a.probability) return b.probability - a.probability;
  const edge = legEdge(b) - legEdge(a);
  if (edge !== 0) return edge;
  const coldA = injuryBoostScore(a) === 0 && last5HitsAtLine(a) <= 2 ? 1 : 0;
  const coldB = injuryBoostScore(b) === 0 && last5HitsAtLine(b) <= 2 ? 1 : 0;
  return coldA - coldB;
}

function officialAngleOk(leg: PickLeg): boolean {
  if (!angleFirstOfficialEnabled()) return true;
  const ctx = getAngleFirstContext();
  if (!ctx) return true;
  return qualifiesOfficialAngleLeg(leg, ctx);
}

function sortLegs(a: PickLeg, b: PickLeg): number {
  return sortLegsForSelection(a, b);
}

function nextRung(leg: PickLeg, picks: PickLeg[]): PickLeg | undefined {
  const same = picks.filter(
    (p) => p.playerId === leg.playerId && p.market === leg.market && p.line > leg.line
  );
  same.sort((a, b) => a.line - b.line);
  return same[0];
}

function meetsFloor(leg: PickLeg): boolean {
  return leg.fairPrice >= MIN_LEG_FAIR;
}

const LABELS: Record<MultiType, string> = {
  mainPlay: "Main Play",
  doubleUp: "Best Double Up",
  booster: "Booster",
  q1Multi: "Best Q1 Play",
  crossGameSgm: "Cross-Game SGM Multi (retired)",
  boostSgm: "Best Multi",
  longshot: "Longshot",
};

export function buildMultis(
  picks: PickLeg[],
  slateSize: number,
  targetProfit = 300,
  minEdgeFraction = DEFAULT_MIN_EDGE,
  q1ExclusionNotes: string[] = [],
  logsByPlayer?: Map<string, PlayerGameLog[]>,
  slateGames: SlateGame[] = [],
  angleFirst?: AngleFirstContext
): MultiBuildResult {
  multiMinEdge = minEdgeFraction;
  resetMultiBuildTraces();
  const mergedAngle =
    angleFirst ??
    (logsByPlayer
      ? buildAngleFirstContext({ picks, logsByPlayer })
      : undefined);
  setAngleFirstContext(mergedAngle);
  const contingentIndex = buildContingentLegIndex(mergedAngle);
  const supportivePicks = picks.filter(
    (p) => p.market.startsWith("q1") || legHasSupportiveReason(p)
  );
  const pool = supportivePicks.filter((p) => meetsFloor(p));
  const catalog = supportivePicks;
  const catalogIndex = buildCatalogMarketIndex(catalog);
  logHeap("multis catalog index");
  const byP = [...pool].sort(sortLegs);
  const notBuilt: MultiNotBuilt[] = [];
  const multis: MultiBet[] = [];
  const fallbackByType = new Map<MultiType, MultiBet[]>();

  const main = buildMainPlay(byP, targetProfit, slateSize, minEdgeFraction, catalog, catalogIndex);
  let mainPlayConfluenceRelaxed = false;
  if (main.bet) {
    multis.push(main.bet);
    fallbackByType.set("mainPlay", [main.bet]);
    mainPlayConfluenceRelaxed = main.confluenceRelaxed === true;
  } else notBuilt.push({ type: "mainPlay", label: LABELS.mainPlay, reason: main.reason });
  logHeap("after mainPlay");

  const doubleUp = buildDoubleUp(byP, minEdgeFraction, catalog, catalogIndex, slateSize);
  fallbackByType.set("doubleUp", doubleUp.candidates);
  if (doubleUp.bet) multis.push(doubleUp.bet);
  else notBuilt.push({ type: "doubleUp", label: LABELS.doubleUp, reason: doubleUp.reason });
  logHeap("after doubleUp");

  let boosterBoostedLegs: PickLeg[] | undefined;
  if (main.bet) {
    const booster = buildBooster(
      main.bet,
      pool,
      catalog,
      catalogIndex,
      minEdgeFraction,
      slateSize,
      contingentIndex
    );
    boosterBoostedLegs = booster.boostedLegs;
    if (booster.bet) {
      multis.push(booster.bet);
      fallbackByType.set("booster", [booster.bet]);
    } else notBuilt.push({ type: "booster", label: LABELS.booster, reason: booster.reason });
  } else {
    notBuilt.push({ type: "booster", label: LABELS.booster, reason: "Needs a Main Play first" });
  }
  logHeap("after booster");

  const q1Attempt = buildQ1Multi(byP, q1ExclusionNotes, logsByPlayer, slateSize);
  multis.push(...q1Attempt.bets);
  logHeap("after q1Multi");

  // Cross-Game SGM retired — no longer built for Home / official card.
  logHeap("after crossGameSgm (retired)");

  const boostSgm = buildBoostSgm(
    supportivePicks,
    minEdgeFraction,
    catalog,
    catalogIndex,
    slateGames
  );
  if (boostSgm.bet) {
    multis.push(boostSgm.bet);
    fallbackByType.set("boostSgm", [boostSgm.bet]);
  } else notBuilt.push({ type: "boostSgm", label: LABELS.boostSgm, reason: boostSgm.reason });
  logHeap("after boostSgm");

  const longshot = buildLongshot(
    byP,
    minEdgeFraction,
    catalog,
    catalogIndex,
    slateSize,
    contingentIndex,
    slateGames
  );
  fallbackByType.set("longshot", longshot.candidates);
  if (longshot.bets.length) multis.push(...longshot.bets);
  else notBuilt.push({ type: "longshot", label: LABELS.longshot, reason: longshot.reason });
  logHeap("after longshot");

  const picksById = new Map(picks.map((p) => [p.id, p]));
  if (boosterBoostedLegs?.length) {
    for (const leg of boosterBoostedLegs) picksById.set(leg.id, leg);
  }
  const clashDropped: { multi: MultiBet; reason: string }[] = [];
  let filtered: MultiBet[] = [];
  for (const m of multis) {
    const legs = m.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
    if (legs.length !== m.legs.length) {
      clashDropped.push({
        multi: m,
        reason: `${LABELS[m.type]}: missing pick for leg id`,
      });
      continue;
    }
    if (m.type !== "q1Multi") {
      const clashes =
        m.type === "crossGameSgm" ? crossGameMultiHasClash(legs) : multiHasClash(legs);
      if (clashes) {
        clashDropped.push({
          multi: m,
          reason: `Clash rule: ${multiClashSummary(legs)}`,
        });
        continue;
      }
    }
    filtered.push(m);
  }

  const { kept, dropped: exposureDropped } = enforceExposureCapWithDrops(
    filtered,
    picksById
  );
  filtered = kept;

  const pushDrop = (multi: MultiBet, reason: string, players?: string[]) => {
    if (multi.type === "longshot" && notBuilt.some((n) => n.type === "longshot")) return;
    if (notBuilt.some((n) => n.type === multi.type && n.variant === multi.variant)) return;
    notBuilt.push({
      type: multi.type,
      label: LABELS[multi.type],
      variant: multi.variant,
      reason,
      players: players ?? playerNamesOnMulti(multi, picksById),
    });
  };

  for (const d of clashDropped) pushDrop(d.multi, d.reason);
  for (const d of exposureDropped) pushDrop(d.multi, d.reason, d.players);

  const rungCache = buildMarketRungCache(picksById);
  const gateViolations: string[] = [];
  const gatedSingles = new Map<MultiType, MultiBet>();
  const gatedQ1: MultiBet[] = [];
  const gatedCross: MultiBet[] = [];

  const tryGateCandidate = (
    cand: MultiBet,
    mainPlayForGate: MultiBet | undefined
  ): boolean => {
    const legs = cand.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
    if (legs.length !== cand.legs.length) return false;
    const result = gateMulti(
      cand,
      legs,
      mainPlayForGate,
      picksById,
      rungCache,
      slateSize
    );
    gateViolations.push(...result.violations);
    return result.ok;
  };

  const pickTypeWithFallback = (
    type: MultiType,
    current: MultiBet | undefined
  ): MultiBet | null => {
    const candidates =
      fallbackByType.get(type)?.length
        ? fallbackByType.get(type)!
        : current
          ? [current]
          : [];
    if (!candidates.length) return null;
    const mainPlayForGate =
      gatedSingles.get("mainPlay") ??
      filtered.find((m) => m.type === "mainPlay");
  let rejections: string[][] = [];
    for (const cand of candidates) {
      const legs = cand.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
      if (legs.length !== cand.legs.length) continue;
      if (duplicateCappedPlayer(legs)) continue;
      if (type !== "q1Multi") {
        const clashes =
          type === "crossGameSgm"
            ? crossGameMultiHasClash(legs)
            : multiHasClash(legs);
        if (clashes) continue;
      }
      if (tryGateCandidate(cand, mainPlayForGate)) return cand;
      rejections.push(
        gateMulti(cand, legs, mainPlayForGate, picksById, rungCache, slateSize)
          .violations
      );
    }
    const sample = current ?? candidates[0];
    if (sample) {
      const legs = sample.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
      const legSummary = legs
        .map((l) => `${l.playerName} ${bookieMarketLabel(l.market, l.line)}`)
        .join(", ");
      const detail = formatGateRejectionSummary(rejections) || "rule gate";
      pushDrop(sample, `Gate: ${detail} (legs: ${legSummary})`);
    }
    return null;
  };

  for (const type of [
    "mainPlay",
    "doubleUp",
    "booster",
    "boostSgm",
    "longshot",
  ] as MultiType[]) {
    const current = filtered.find((m) => m.type === type);
    if (!current && !(fallbackByType.get(type)?.length)) continue;
    const picked = pickTypeWithFallback(type, current);
    if (picked) {
      if (type === "mainPlay" || type === "doubleUp") {
        const legs = picked.legs
          .map((id) => picksById.get(id))
          .filter(Boolean) as PickLeg[];
        stampValueFillTag(legs.filter((l) => !isQualifyingMainPlayAngleLeg(l)));
      }
      gatedSingles.set(type, picked);
    }
  }
  for (const m of filtered.filter((x) => x.type === "q1Multi")) {
    if (tryGateCandidate(m, gatedSingles.get("mainPlay"))) gatedQ1.push(m);
    else pushDrop(m, "Gate: Q1 multi failed rule check");
  }
  for (const m of filtered.filter((x) => x.type === "crossGameSgm")) {
    if (tryGateCandidate(m, gatedSingles.get("mainPlay"))) gatedCross.push(m);
    else {
      const legs = m.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
      const detail =
        formatGateRejectionSummary([
          gateMulti(m, legs, gatedSingles.get("mainPlay"), picksById, rungCache, slateSize)
            .violations,
        ]) || "rule gate";
      pushDrop(m, `Gate: ${detail}`, playerNamesOnMulti(m, picksById));
    }
  }

  const stampIfContingent = (m: MultiBet): MultiBet => {
    const legs = m.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
  return stampContingentOnMulti(m, legs, contingentIndex);
  };

  let finalBets = [
    ...[...gatedSingles.values()].map(stampIfContingent),
    ...gatedQ1.map(stampIfContingent),
    ...gatedCross.map(stampIfContingent),
  ];
  if (!finalBets.some((m) => m.type === "mainPlay")) {
    const booster = finalBets.find((m) => m.type === "booster");
    if (booster) {
      finalBets = finalBets.filter((m) => m.type !== "booster");
      pushDrop(booster, "Booster: Main Play not built or removed");
    }
  }
  if (q1Attempt.coreNotBuiltReason) {
    if (
      !finalBets.some((m) => m.type === "q1Multi") &&
      !notBuilt.some((n) => n.type === "q1Multi")
    ) {
      notBuilt.push({
        type: "q1Multi",
        label: LABELS.q1Multi,
        reason: q1Attempt.coreNotBuiltReason,
      });
    }
  }

  finalBets = dedupeQ1Multis(finalBets, picksById, logsByPlayer);
  finalBets = applySameGameCardPricingToBets(finalBets, picks);

  logMultiBuildSummary({ picks, pool, built: finalBets, notBuilt });

  return {
    bets: finalBets,
    notBuilt,
    gateViolations,
    ...(mainPlayConfluenceRelaxed ? { mainPlayConfluenceRelaxed: true } : {}),
  };
}

export { qualifiesMainPlayLeg } from "./main-play-eligibility.js";

function countPerGame(chosen: PickLeg[], gameId: string): number {
  return chosen.filter((l) => l.gameId === gameId).length;
}

function mainPlaySummary(legs: PickLeg[], bookie: string): string {
  const angleN = legs.filter((l) => isQualifyingMainPlayAngleLeg(l)).length;
  const valueN = legs.length - angleN;
  return valueN > 0
    ? `${angleN} angle + ${valueN} value @ ${bookie}`
    : `${angleN} angle legs @ ${bookie}`;
}

function crossGameMinCovered(slateLength: number): number {
  if (slateLength > 0 && slateLength <= 4) return 2;
  return CROSS_SGM_MIN_GAMES;
}

const CROSS_GAME_PREFERRED_BOOKIES = ["Sportsbet", "PointsBet", "Neds"] as const;

function crossGameBookieOrder(picks: PickLeg[]): string[] {
  const scored = bookiesByCoverage(picks, CARD_FEED_BOOKIES);
  const preferred = CROSS_GAME_PREFERRED_BOOKIES.filter((b) => scored.includes(b));
  const rest = scored.filter((b) => !preferred.includes(b as (typeof CROSS_GAME_PREFERRED_BOOKIES)[number]));
  return [...preferred, ...rest];
}

function mainPlayLegNeed(): { min: number; max: number } {
  return { min: PLAYBOOK_MAIN_LEGS_MIN, max: PLAYBOOK_MAIN_LEGS_MAX };
}

function mainPlayScoringMarket(market: string): boolean {
  const core = market.startsWith("q1") ? market.slice(2) : market;
  return core === "pts" || core === "3pm";
}

/** Same game + team: at most one pts/3pm scorer leg. */
function sameTeamMainPlayScorersCompete(a: PickLeg, b: PickLeg): boolean {
  if (a.gameId !== b.gameId || a.team !== b.team) return false;
  return mainPlayScoringMarket(a.market) && mainPlayScoringMarket(b.market);
}

/**
 * Main Play pairing:
 * - slate 1 game: 3 legs from that game, max 2/team, no competing legs
 * - slate 2 games: max 2 non-competing legs per game, one scorer per team
 * - slate 3+ games: max 1 leg per team
 */
function canAddMainPlayLeg(
  chosen: PickLeg[],
  leg: PickLeg,
  slateSize: number
): boolean {
  for (const mate of chosen) {
    if (sameTeamMainPlayScorersCompete(mate, leg)) return false;
  }
  const mates = chosen.filter((p) => p.gameId === leg.gameId);
  for (const mate of mates) {
    if (sameGameLegsCompete(mate, leg)) return false;
  }
  if (slateSize === 1) {
    if (mates.length >= 3) return false;
    const teamCount = chosen.filter((p) => p.team === leg.team).length;
    if (teamCount >= 2) return false;
    return true;
  }
  if (slateSize === 2) {
    if (mates.length >= 2) return false;
    const teamCount = chosen.filter((p) => p.team === leg.team).length;
    if (teamCount >= maxMainPlayLegsPerTeam(slateSize)) return false;
    return true;
  }
  const teamCount = chosen.filter((p) => p.team === leg.team).length;
  if (teamCount >= maxMainPlayLegsPerTeam(slateSize)) return false;
  return true;
}

function hasQuestionableAnchor(legs: PickLeg[]): boolean {
  if (!legs.length) return false;
  const top = [...legs].sort((a, b) => b.probability - a.probability)[0];
  return Boolean(top.questionable);
}

/**
 * Pick the strongest angle rung at this bookie among lines that pass all per-leg gates
 * (fair ≥1.30, $1.50+ band, L10, absence / fair-vs-price rung rules).
 */
function angleRungsAtBookie(
  seed: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): PickLeg[] {
  if (!isQualifyingMainPlayAngleLeg(seed)) return [];
  const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
  const selected = selectBuilderRungAtBookie(seed, bookie, catalog, index, ctx, {
    nearLinePolicy: "mainPlayDoubleUp",
  });
  if (!selected || !isQualifyingMainPlayAngleLeg(selected)) return [];
  return [selected];
}

function mainPlayPoolAtBookie(
  eligible: PickLeg[],
  bookie: string,
  _minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  slateCtx: MainPlaySlateContext
): PickLeg[] {
  const { slateSize } = slateCtx;
  const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
  const byId = new Map<string, PickLeg>();

  const angleSeeds = eligible.filter((l) => isQualifyingMainPlayAngleLeg(l));
  const seenPlayerMarket = new Set<string>();
  for (const seed of angleSeeds) {
    const key = `${seed.playerId}:${seed.market}`;
    if (seenPlayerMarket.has(key)) continue;
    seenPlayerMarket.add(key);
    for (const rung of angleRungsAtBookie(seed, bookie, catalog, index)) {
      if (!qualifiesMainPlaySlateLeg(rung, bookie, slateCtx)) continue;
      byId.set(rung.id, rung);
    }
  }

  for (const leg of eligible) {
    if (leg.market === "3pm") continue;
    if (isQualifyingMainPlayAngleLeg(leg)) continue;
    const valueFill = qualifiesMainPlayValueFillLeg(leg, bookie);
    if (!valueFill && !legPassesBuilderRungPickGates(leg, bookie, ctx, { mutateColdNote: true })) {
      continue;
    }
    const priced = asBookieLeg(leg, bookie, catalog, index);
    if (!priced) continue;
    const legPrice = legPriceAtBookie(priced, bookie);
    if (legPrice == null || legPrice + 1e-9 < MAIN_PLAY_SLATE_LEG_MIN) continue;
    if (
      valueFill &&
      legPrice > MAIN_PLAY_SLATE_FILL_MAX + 1e-9 &&
      !isQualifyingMainPlayAngleLeg(priced)
    ) {
      continue;
    }
    if (
      !qualifiesMainPlayValueFillLeg(priced, bookie) &&
      !legPassesBuilderRungPickGates(priced, bookie, ctx, { mutateColdNote: true })
    ) {
      continue;
    }
    if (!qualifiesMainPlaySlateLeg(priced, bookie, slateCtx)) continue;
    if (!mainPlayNearLineOk(priced, bookie, catalog, index)) continue;
    byId.set(priced.id, priced);
  }

  return pruneOneLegPerTeam(
    [...byId.values()].sort((a, b) => {
      const slateRank = compareMainPlaySlateLegs(a, b);
      if (slateRank !== 0) return slateRank;
      return sortMainPlayPoolLegs(a, b);
    }),
    slateSize,
    bookie
  );
}

function qualifiesDoubleUpStructural(leg: PickLeg): boolean {
  return qualifiesPlaybookDoubleUpStructural(leg);
}

function doubleUpEvAtBookie(legs: PickLeg[], bookie: string): number {
  return legs.reduce((s, l) => {
    const price = legPriceAtBookie(l, bookie) ?? l.bestPrice ?? 0;
    return s + (price - l.takeAt);
  }, 0);
}

function compareDoubleUpCand(
  a: { legs: PickLeg[]; bookie: string },
  b: { legs: PickLeg[]; bookie: string }
): number {
  const priority = priorityAngleCount(b.legs) - priorityAngleCount(a.legs);
  if (priority !== 0) return priority;
  const games = distinctGameCount(b.legs) - distinctGameCount(a.legs);
  if (games !== 0) return games;
  const tierA = cardTierForLegs(a.legs, a.bookie);
  const tierB = cardTierForLegs(b.legs, b.bookie);
  const tierCmp = compareCardTiers(tierA, tierB);
  if (tierCmp !== 0) return tierCmp;
  return doubleUpEvAtBookie(b.legs, b.bookie) - doubleUpEvAtBookie(a.legs, a.bookie);
}

function buildDoubleUp(
  picks: PickLeg[],
  minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  slateSize = 8
): { bet: MultiBet | null; candidates: MultiBet[]; reason: string } {
  const structural = picks.filter(
    (l) =>
      qualifiesDoubleUpStructural(l) ||
      qualifiesDoubleUpEvValueFill(l, l.bestBookie ?? undefined)
  );
  if (structural.length < 1) {
    const reason = `Only ${structural.length} playbook angle legs for Double Up (need 1+)`;
    pushMultiBuildTrace({
      type: "doubleUp",
      eligible: structural.length,
      bestEdgePool: 0,
      clashCandidates: 0,
      rangeCandidates: 0,
      built: false,
      detail: reason,
    });
    return { bet: null, candidates: [], reason };
  }

  type DoubleCand = {
    legs: PickLeg[];
    bookie: string;
    p: number;
    total: number;
  };
  const singles: DoubleCand[] = [];
  const pairs: DoubleCand[] = [];
  let maxEdgePool = 0;
  let maxEdgeBookie = "";
  let maxRange = 0;
  let clashSkipped = 0;

  const duCtx = builderRungContextFromAngleFirst(getAngleFirstContext());
  for (const bookie of bookiesByCoverage(structural, CARD_FEED_BOOKIES)) {
    const seenDuPlayerMarket = new Set<string>();
    const pool: PickLeg[] = [];
    for (const seed of structural) {
      const key = `${seed.playerId}:${seed.market}`;
      if (seenDuPlayerMarket.has(key)) continue;
      if (isQualifyingMainPlayAngleLeg(seed)) {
        const picked = selectBuilderRungAtBookie(seed, bookie, catalog, index, duCtx, {
          nearLinePolicy: "mainPlayDoubleUp",
        });
        if (!picked) continue;
        seenDuPlayerMarket.add(key);
        pool.push(picked);
        continue;
      }
      if (qualifiesDoubleUpEvValueFill(seed, bookie)) {
        const priced = asBookieLeg(seed, bookie, catalog, index);
        if (priced && mainPlayNearLineOk(priced, bookie, catalog, index)) pool.push(priced);
        continue;
      }
      if (
        !qualifiesPlaybookOfficialLeg(seed, bookie) ||
        !legPassesBuilderRungPickGates(seed, bookie, duCtx, { mutateColdNote: true })
      ) {
        continue;
      }
      const priced = asBookieLeg(seed, bookie, catalog, index);
      if (priced && mainPlayNearLineOk(priced, bookie, catalog, index)) pool.push(priced);
    }
    pool.sort(sortLegs);
    const limited = pool.slice(0, 24);
    if (limited.length > maxEdgePool) {
      maxEdgePool = limited.length;
      maxEdgeBookie = bookie;
    }
    if (!limited.length) continue;

    for (const leg of limited) {
      const price = legPriceAtBookie(leg, bookie) ?? leg.bestPrice ?? 0;
      if (price + 1e-9 < DOUBLE_UP_MIN || price > DOUBLE_UP_MAX) continue;
      maxRange += 1;
      singles.push({
        legs: [leg],
        bookie,
        p: leg.probability,
        total: price,
      });
    }

    if (limited.length < 2) continue;
    for (let i = 0; i < limited.length; i++) {
      for (let j = i + 1; j < limited.length; j++) {
        const a = limited[i]!;
        const b = limited[j]!;
        if (a.gameId === b.gameId) {
          if (slateSize !== 1) continue;
          if (sameGameLegsCompete(a, b)) continue;
          const teamCount = a.team === b.team ? 2 : 1;
          if (teamCount > 2) continue;
        }
        const chosen = [a, b];
        if (multiHasClash(chosen)) {
          clashSkipped += 1;
          continue;
        }
        const total = comboProduct(chosen, bookie);
        if (total < DOUBLE_UP_MIN || total > DOUBLE_UP_MAX) continue;
        maxRange += 1;
        pairs.push({
          legs: chosen,
          bookie,
          p: combinedProb(chosen),
          total,
        });
      }
    }
  }

  const pool = singles.length ? singles : pairs;
  if (!pool.length) {
    const reason =
      maxEdgePool < 1
        ? `No Double Up legs at builder strength (best ${maxEdgeBookie}=${maxEdgePool})`
        : `No 1–2 leg Double Up @ $${DOUBLE_UP_MIN}–$${DOUBLE_UP_MAX} (pool best ${maxEdgeBookie}=${maxEdgePool}, range-cands ${maxRange})`;
    pushMultiBuildTrace({
      type: "doubleUp",
      eligible: structural.length,
      bestEdgePool: maxEdgePool,
      bestBookie: maxEdgeBookie,
      clashCandidates: clashSkipped,
      rangeCandidates: maxRange,
      built: false,
      detail: reason,
    });
    return { bet: null, candidates: [], reason };
  }

  pool.sort(
    (a, b) =>
      compareDoubleUpCand(a, b) ||
      mainPlayEvValueRank(b.legs[0]!, b.bookie) - mainPlayEvValueRank(a.legs[0]!, a.bookie) ||
      b.p - a.p ||
      b.total - a.total ||
      a.legs.length - b.legs.length
  );
  const best = pool[0]!;

  const seenDu = new Set<string>();
  const candidates: MultiBet[] = [];
  for (const row of pool) {
    const key = row.legs
      .map((l) => l.id)
      .sort()
      .join("|");
    if (seenDu.has(key)) continue;
    seenDu.add(key);
    const { p, fair, takeAt } = combinedPrice(row.legs);
    candidates.push({
      type: "doubleUp",
      label: "Best Double Up",
      legs: row.legs.map((l) => l.id),
      combinedProbability: p,
      combinedFairPrice: fair,
      combinedTakeAt: takeAt,
      ...overlayForBookie(row.legs, row.bookie, catalog, index),
      summary: `${row.legs.length} leg${row.legs.length === 1 ? "" : "s"} · aim ~$2 @ one bookie`,
    });
  }

  const { p, fair, takeAt } = combinedPrice(best.legs);
  pushMultiBuildTrace({
    type: "doubleUp",
    eligible: structural.length,
    bestEdgePool: maxEdgePool,
    bestBookie: best.bookie,
    clashCandidates: clashSkipped,
    rangeCandidates: maxRange,
    built: true,
    detail: `${best.legs.length} leg(s) @ ${best.bookie} $${best.total.toFixed(2)}${singles.length ? " · single-first" : " · 2-leg fallback"}`,
  });

  const bet: MultiBet = {
    type: "doubleUp",
    label: "Best Double Up",
    legs: best.legs.map((l) => l.id),
    combinedProbability: p,
    combinedFairPrice: fair,
    combinedTakeAt: takeAt,
    ...overlayForBookie(best.legs, best.bookie, catalog, index),
    summary: `${best.legs.length} leg${best.legs.length === 1 ? "" : "s"} · aim ~$2 @ one bookie`,
  };
  return { bet, candidates: candidates.length ? candidates : [bet], reason: "" };
}

function buildMainPlay(
  picks: PickLeg[],
  _targetProfit: number,
  slateSize: number,
  minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): { bet: MultiBet | null; reason: string; confluenceRelaxed?: boolean } {
  const attempt = (
    eligible: PickLeg[],
    search: {
      minTotal: number;
      maxTotal: number;
      requireEdge: boolean;
      minCardTier?: CardTier;
      minLegTier?: CardTier;
      minLegs?: number;
      maxLegs?: number;
      playbookOfficial?: boolean;
    }
  ): { bet: MultiBet | null; reason: string } => {
  const needLegs = search.minLegs ?? mainPlayLegNeed().min;
  if (eligible.length < needLegs) {
    const reason = `Main Play not built: only ${eligible.length} of ${needLegs} legs qualify (need a named angle and $1.50+ at one bookie).`;
    pushMultiBuildTrace({
      type: "mainPlay",
      eligible: eligible.length,
      bestEdgePool: 0,
      clashCandidates: 0,
      rangeCandidates: 0,
      built: false,
      detail: reason,
    });
    return { bet: null, reason };
  }

  let best: {
    legs: PickLeg[];
    bookie: string;
    p: number;
    total: number;
    surplus: number;
    rank: number;
  } | null = null;
  let maxEdgePool = 0;
  let maxEdgeBookie = "";
  let maxRange = 0;
  let maxClash = 0;
  let bestShortfall: string | null = null;

  const slateCtx: MainPlaySlateContext = {
    picks: catalog,
    injuries: getAngleFirstContext()?.injuries ?? [],
    slateSize,
  };

  for (const bookie of bookiesByCoverage(eligible, CARD_FEED_BOOKIES)) {
    const pool = mainPlayPoolAtBookie(
      eligible,
      bookie,
      minEdgeFraction,
      catalog,
      index,
      slateCtx
    );
    if (pool.length > maxEdgePool) {
      maxEdgePool = pool.length;
      maxEdgeBookie = bookie;
    }
    if (pool.length < needLegs) continue;
    const found = findMainPlaySubset(pool, slateSize, bookie, search);
    maxRange = Math.max(maxRange, found.rangeCandidates);
    maxClash = Math.max(maxClash, found.clashCandidates);
    if (found.shortfall) bestShortfall = found.shortfall;
    if (!found.legs) continue;
    const total = comboProduct(found.legs, bookie);
    const p = combinedProb(found.legs);
    const fair = 1 / p;
    const surplus = edgeSurplus(total, fair);
    const rank = mainPlayRankScore(found.legs, bookie);
    const cand = {
      bookie,
      legs: found.legs,
      rank,
      buildTotal: total,
      p,
      surplus,
    };
    if (best) {
      const cmp = compareStrongestBuildBookie(
        { bookie: best.bookie, legs: best.legs, rank: best.rank, buildTotal: best.total },
        { bookie: cand.bookie, legs: cand.legs, rank: cand.rank, buildTotal: cand.buildTotal }
      );
      if (cmp <= 0) continue;
    }
    best = { legs: cand.legs, bookie: cand.bookie, p: cand.p, total: cand.buildTotal, surplus: cand.surplus, rank: cand.rank };
  }

    if (!best) {
    const reason =
      maxEdgePool < needLegs
        ? `Main Play not built: fewer than ${needLegs} qualifying legs on slate after team/game and rung gates (most at ${maxEdgeBookie}: ${maxEdgePool}).`
        : bestShortfall
          ? `Main Play not built: ${bestShortfall}`
          : `Main Play not built: no ${needLegs}-leg combo at one bookie under $${PLAYBOOK_MAIN_COMBINED_MAX} without clashes.`;
    pushMultiBuildTrace({
      type: "mainPlay",
      eligible: eligible.length,
      bestEdgePool: maxEdgePool,
      bestBookie: maxEdgeBookie,
      clashCandidates: maxClash,
      rangeCandidates: maxRange,
      built: false,
      detail: reason,
    });
    return { bet: null, reason };
  }

  const { p, fair, takeAt } = combinedPrice(best.legs);
  pushMultiBuildTrace({
    type: "mainPlay",
    eligible: eligible.length,
    bestEdgePool: maxEdgePool,
    bestBookie: best.bookie,
    clashCandidates: maxClash,
    rangeCandidates: maxRange,
    built: true,
      detail: `${best.legs.length} legs @ ${best.bookie} $${best.total.toFixed(2)} · shrunk lift × probability then price vs fair, total ≤ $${PLAYBOOK_MAIN_COMBINED_MAX}`,
  });

  return {
    bet: {
      type: "mainPlay",
      label: "Main Play",
      legs: best.legs.map((l) => l.id),
      combinedProbability: p,
      combinedFairPrice: fair,
      combinedTakeAt: takeAt,
      ...overlayForBookie(best.legs, best.bookie, catalog, index),
      summary: mainPlaySummary(best.legs, best.bookie),
    },
    reason: "",
  };
  };

  const structural = picks.filter((l) => {
    if (l.market === "3pm") return false;
    return (
      qualifiesPlaybookMainStructural(l) ||
      qualifiesMainPlayValueFillLeg(l) ||
      isMainPlayValueFillLeg(l) ||
      mainPlayStructuralOk(l)
    );
  });
  const angleStructural = structural.filter((l) => isQualifyingMainPlayAngleLeg(l));
  const valueStructural = structural.filter((l) => !isQualifyingMainPlayAngleLeg(l));
  const angleIds = new Set(angleStructural.map((l) => l.id));
  const eligible = [
    ...[...angleStructural, ...valueStructural.filter((l) => !angleIds.has(l.id))].sort(
      compareMainPlaySlateLegs
    ),
  ];
  const legNeed = mainPlayLegNeed();
  const playbookSearch = {
    minLegs: legNeed.min,
    maxLegs: legNeed.max,
    playbookOfficial: true as const,
    requireEdge: false as const,
  };
  const tryPlaybookMain = (
    minTotal: number,
    maxTotal: number,
    opts?: { maxLegs?: number; minLegs?: number }
  ) =>
    attempt(eligible, {
      ...playbookSearch,
      minTotal,
      maxTotal,
      ...(opts?.maxLegs != null ? { maxLegs: opts.maxLegs } : {}),
      ...(opts?.minLegs != null ? { minLegs: opts.minLegs } : {}),
    });

  const built = tryPlaybookMain(PLAYBOOK_MAIN_COMBINED_MIN, PLAYBOOK_MAIN_COMBINED_MAX, {
    minLegs: legNeed.min,
    maxLegs: legNeed.max,
  });
  return { ...built, confluenceRelaxed: false };
}

function findMainPlaySubset(
  pool: PickLeg[],
  slateSize: number,
  bookie?: string,
  search?: {
    minTotal: number;
    maxTotal: number;
    requireEdge?: boolean;
    minCardTier?: CardTier;
    minLegTier?: CardTier;
    minLegs?: number;
    maxLegs?: number;
    playbookOfficial?: boolean;
  }
): {
  legs: PickLeg[] | null;
  rangeCandidates: number;
  clashCandidates: number;
  shortfall?: string;
} {
  const byGame = new Map<string, PickLeg[]>();
  for (const leg of pool) {
    const arr = byGame.get(leg.gameId) ?? [];
    arr.push(leg);
    byGame.set(leg.gameId, arr);
  }
  for (const [gid, legs] of byGame) {
    byGame.set(
      gid,
      [...legs].sort((a, b) => {
        const angA = isQualifyingMainPlayAngleLeg(a) ? 1 : 0;
        const angB = isQualifyingMainPlayAngleLeg(b) ? 1 : 0;
        if (angB !== angA) return angB - angA;
        return sortMainPlayPoolLegs(a, b);
      })
    );
  }
  const gameIds = [...byGame.keys()];
  let rangeCandidates = 0;
  let clashSkipped = 0;

  type Ranked = {
    legs: PickLeg[];
    total: number;
    p: number;
    surplus: number;
    actual: number;
    req: number;
    legCount: number;
    gameCount: number;
    cardTier: ReturnType<typeof cardTierForLegs>;
    rank: number;
  };
  const ranked: { bestPassing: Ranked | null; worstShort: Ranked | null } = {
    bestPassing: null,
    worstShort: null,
  };

  const maxLegs = search?.maxLegs ?? 4;

  const minLegs = search?.minLegs ?? 2;

  const consider = (chosen: PickLeg[]) => {
    const depth = chosen.length;
    if (depth < minLegs || depth > maxLegs) return;
    const combo = comboProduct(chosen, bookie);
    const minT = search?.minTotal ?? MAIN_PLAY_COMBINED_MIN;
    const maxT = search?.maxTotal ?? MAIN_PLAY_COMBINED_MAX;
    if (combo < minT || combo > maxT) return;
    if (threesCount(chosen) > 1) return;
    if (multiHasClash(chosen)) {
      clashSkipped += 1;
      return;
    }
    if (hasQuestionableAnchor(chosen)) return;
    const b = bookie ?? chosen[0]?.bestBookie ?? "";
    let valueAt2 = 0;
    let under150 = 0;
    for (const leg of chosen) {
      const price = legPriceAtBookie(leg, b);
      if (price != null && price + 1e-9 >= 2 && hasValueAtBookie(leg, b)) valueAt2 += 1;
      if (price != null && price + 1e-9 < 1.5) under150 += 1;
    }
    if (!search?.playbookOfficial) {
      if (valueAt2 < 1) return;
      if (under150 > 1) return;
    }
    rangeCandidates += 1;
    const total = combo;
    const p = combinedProb(chosen);
    const fair = 1 / p;
    const actual = actualEdgeFraction(total, fair);
    const req = requiredEdge(total);
    const surplus = edgeSurplus(total, fair);
    const row: Ranked = {
      legs: chosen,
      total,
      p,
      surplus,
      actual,
      req,
      legCount: depth,
      gameCount: distinctGameCount(chosen),
      cardTier: cardTierForLegs(chosen, b),
      rank: search?.playbookOfficial ? mainPlayRankScore(chosen, b) : 0,
    };
    const better =
      search?.playbookOfficial
        ? !ranked.bestPassing || row.rank > ranked.bestPassing.rank
        : !ranked.bestPassing || compareMainPlayCandidates(row, ranked.bestPassing) < 0;
    if (search?.requireEdge === false || actual + 1e-12 >= req) {
      if (better) ranked.bestPassing = row;
    } else if (
      !ranked.worstShort ||
      actual > ranked.worstShort.actual + 1e-12 ||
      (Math.abs(actual - ranked.worstShort.actual) < 1e-12 &&
        total > ranked.worstShort.total)
    ) {
      ranked.worstShort = row;
    }
  };

  function dfs(depth: number, chosen: PickLeg[]) {
    if (depth >= minLegs && depth <= maxLegs) consider(chosen);
    if (depth >= maxLegs) return;
    for (const gid of gameIds) {
      for (const leg of (byGame.get(gid) ?? []).slice(0, 8)) {
        if (!canAddMainPlayLeg(chosen, leg, slateSize)) continue;
        const next = [...chosen, leg];
        if (threesCount(next) > 1) continue;
        if (multiHasClash(next)) continue;
        dfs(depth + 1, next);
      }
    }
  }
  dfs(0, []);

  if (!ranked.bestPassing) {
    const shortfall = ranked.worstShort
      ? formatEdgeShortfall(
          ranked.worstShort.total,
          ranked.worstShort.actual,
          ranked.worstShort.req
        )
      : undefined;
    return {
      legs: null,
      rangeCandidates,
      clashCandidates: clashSkipped,
      shortfall,
    };
  }

  return {
    legs: ranked.bestPassing.legs,
    rangeCandidates,
    clashCandidates: clashSkipped,
  };
}

function treblePrice(three: PickLeg[]): number {
  return combinedBetPrice(three);
}

type BoosterLegChoice = { leg: PickLeg; stepped: boolean };

function pricedNextRungAtBookie(
  mainLeg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): PickLeg | null {
  if (!meetsFloor(mainLeg)) return null;
  const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
  const fromCatalog = selectNextValidBuilderRungAtBookie(
    mainLeg,
    bookie,
    catalog,
    index,
    ctx,
    { nearLinePolicy: "boosterCrossSgm" }
  );
  if (fromCatalog) return fromCatalog;
  const ladder = ladderForPlayerMarket(index, mainLeg.playerId, mainLeg.market);
  for (const p of ladder) {
    if (p.line <= mainLeg.line || !meetsFloor(p)) continue;
    let raw = legPriceAtBookie(p, bookie) ?? bookiePriceFromOfferedMap(p.bookiePrices, bookie);
    if (raw == null) {
      const prices = offeredBookiePrices(mainLeg.playerName, mainLeg.market, p.line);
      raw = bookiePriceFromOfferedMap(prices, bookie);
    }
    if (raw == null) continue;
    const priced = asBookieLegOnDemand(p, bookie, raw);
    if (
      legPassesBuilderRungPickGates(priced, bookie, ctx, { mutateColdNote: true }) &&
      legPassesNearLineCardRungLimit(priced, "boosterCrossSgm", bookie, catalog, index)
    ) {
      return priced;
    }
  }
  return null;
}

function boosterLegChoices(
  mainLeg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): { choices: BoosterLegChoice[]; higherRungs: number; pricedRungs: number } {
  const choices: BoosterLegChoice[] = [];
  const base = asBookieLeg(mainLeg, bookie, catalog, index);
  if (base) choices.push({ leg: base, stepped: false });

  const ladder = ladderForPlayerMarket(index, mainLeg.playerId, mainLeg.market);
  const higher = ladder.filter((p) => p.line > mainLeg.line && meetsFloor(p));
  const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
  const stepped = pricedNextRungAtBookie(mainLeg, bookie, catalog, index);
  if (stepped) {
    const threesTooHigh =
      mainLeg.market === "3pm" && stepped.line > mainLeg.line + 1;
    if (!threesTooHigh) choices.push({ leg: stepped, stepped: true });
  }

  const pricedCount = higher.filter((p) => {
    const raw =
      legPriceAtBookie(p, bookie) ??
      bookiePriceFromOfferedMap(p.bookiePrices, bookie) ??
      bookiePriceFromOfferedMap(offeredBookiePrices(mainLeg.playerName, mainLeg.market, p.line), bookie);
    return raw != null;
  }).length;

  return { choices, higherRungs: higher.length, pricedRungs: stepped ? 1 : pricedCount };
}

function boosterLegDiag(
  mainLeg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex
): string {
  const { higherRungs, pricedRungs } = boosterLegChoices(mainLeg, bookie, catalog, index);
  const label = `${mainLeg.playerName} ${bookieMarketLabel(mainLeg.market, mainLeg.line)} @ ${bookie}`;
  if (higherRungs === 0) return `${label}: no higher rung`;
  if (pricedRungs === 0) {
    return `${label}: ${higherRungs} higher rung(s), none priced`;
  }
  return `${label}: next rung offered (${pricedRungs})`;
}

function qualifiesBuilderLegWithContingent(
  leg: PickLeg,
  bookie: string,
  contingentIndex: Map<string, ContingentLegMeta>
): boolean {
  const meta = contingentIndex.get(leg.id);
  if (meta?.meetsBuilder) {
    if (builderLegHasAntiBet(leg)) return false;
    if (!builderLegHasMyBookiePrice(leg, bookie)) return false;
    return contingentBlendedMeetsCardPrice(leg, bookie, meta);
  }
  return qualifiesCardBuilderLeg(leg, bookie);
}

function boosterLegsMeetEdge(
  boosted: PickLeg[],
  bookie: string,
  contingentIndex: Map<string, ContingentLegMeta>
): boolean {
  return boosted.every((l) => qualifiesBuilderLegWithContingent(l, bookie, contingentIndex));
}

function betterBoosterCandidate(
  a: { surplus: number; p: number; total: number },
  b: { surplus: number; p: number; total: number } | null
): boolean {
  if (!b) return true;
  if (a.surplus > b.surplus + 1e-12) return true;
  if (Math.abs(a.surplus - b.surplus) > 1e-12) return false;
  if (a.p > b.p + 1e-12) return true;
  if (Math.abs(a.p - b.p) > 1e-12) return false;
  return a.total > b.total + 1e-12;
}

type BoosterComboPick = {
  legs: PickLeg[];
  stepped: number;
  surplus: number;
  p: number;
  total: number;
};

function pickBoosterAtBookie(
  mainLegs: PickLeg[],
  choicesByLeg: BoosterLegChoice[][],
  bookie: string,
  shownBookie: string,
  minEdgeFraction: number,
  minStepped: number,
  contingentIndex: Map<string, ContingentLegMeta>
): { legs: PickLeg[]; stepped: number; combosTried: number } | null {
  let combosTried = 0;
  let best: BoosterComboPick | undefined;

  const dfs = (idx: number, chosen: PickLeg[], steppedFlags: boolean[]) => {
    if (chosen.length > Math.max(BOOSTER_MAX_LEGS, mainLegs.length)) return;
    if (idx >= mainLegs.length) {
      const stepped = steppedFlags.filter(Boolean).length;
      if (stepped < minStepped) return;
      if (multiHasClash(chosen)) return;
      const totalProbe = comboProduct(chosen, bookie);
      if (totalProbe > BOOSTER_COMBINED_MAX + 1e-9) return;
      if (!boosterLegsMeetEdge(chosen, bookie, contingentIndex)) return;
      const total = comboProduct(chosen, bookie);
      if (total <= 1) return;
      const p = combinedProb(chosen);
      const surplus = edgeSurplus(total, 1 / p);
      const cand = { legs: chosen, stepped, surplus, p, total };
      if (betterBoosterCandidate(cand, best ?? null)) best = cand;
      return;
    }
    const row = choicesByLeg[idx];
    if (!row?.length) return;
    for (const choice of row) {
      combosTried += 1;
      const next = [...chosen, choice.leg];
      if (multiHasClash(next)) continue;
      dfs(idx + 1, next, [...steppedFlags, choice.stepped]);
    }
  };
  dfs(0, [], []);
  if (!best) return null;
  return { legs: best.legs, stepped: best.stepped, combosTried };
}

function buildBoosterSlateAngleFallback(
  pool: PickLeg[],
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  contingentIndex: Map<string, ContingentLegMeta>,
  minEdgeFraction = DEFAULT_MIN_EDGE,
  slateSize = 8
): { bet: MultiBet | null; reason: string } {
  const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
  const bookies = bookiesByCoverage(pool, CARD_FEED_BOOKIES);
  let best: { legs: PickLeg[]; bookie: string; total: number } | null = null;

  for (const bookie of bookies) {
    const stepped: PickLeg[] = [];
    for (const leg of pool) {
      if (
        !isQualifyingMainPlayAngleLeg(leg) &&
        !playbookPlayFromLeg(leg) &&
        !leg.tags.includes("High probability")
      ) {
        continue;
      }
      if (hasCheckNews(leg)) continue;
      const ladder = ladderForPlayerMarket(index, leg.playerId, leg.market);
      const lower = ladder.some((p) => p.line < leg.line && meetsFloor(p));
      if (!lower) continue;
      const raw = legPriceAtBookie(leg, bookie);
      if (raw == null) continue;
      const priced = asBookieLegOnDemand(leg, bookie, raw);
      if (!legPassesBuilderRungPickGates(priced, bookie, ctx, { mutateColdNote: true })) {
        continue;
      }
      if (!qualifiesBuilderLegWithContingent(priced, bookie, contingentIndex)) continue;
      if (
        !legPassesNearLineCardRungLimit(priced, "boosterCrossSgm", bookie, catalog, index)
      ) {
        continue;
      }
      stepped.push(priced);
    }
    stepped.sort((a, b) => compareCardBuilderLegs(a, b, bookie));
    const top = stepped.slice(0, 10);
    const singleGame = slateSize === 1;
    const target = Math.min(
      BOOSTER_MAX_LEGS,
      singleGame ? 3 : slateSize > 0 && slateSize <= 4 ? 2 : 3
    );
    if (top.length < target) continue;

    const dfs = (start: number, chosen: PickLeg[]) => {
      if (chosen.length === target) {
        if (multiHasClash(chosen)) return;
        if (
          chosen.some((leg, i) =>
            chosen.some((other, j) => j > i && sameGameLegsCompete(leg, other))
          )
        ) {
          return;
        }
        if (singleGame) {
          const byTeam = new Map<string, number>();
          for (const leg of chosen) {
            byTeam.set(leg.team, (byTeam.get(leg.team) ?? 0) + 1);
          }
          if ([...byTeam.values()].some((n) => n > 2)) return;
        }
        const total = comboProduct(chosen, bookie);
        if (total > BOOSTER_COMBINED_MAX + 1e-9 || total <= 1) return;
        if (
          !chosen.every((l) =>
            qualifiesBuilderLegWithContingent(l, bookie, contingentIndex)
          )
        ) {
          return;
        }
        if (
          !best ||
          total > best.total ||
          (Math.abs(total - best.total) < 1e-9 && chosen.length > best.legs.length)
        ) {
          best = { legs: chosen, bookie, total };
        }
        return;
      }
      for (let i = start; i < top.length; i++) {
        const next = top[i]!;
        if (
          singleGame &&
          chosen.filter((l) => l.team === next.team).length >= 2
        ) {
          continue;
        }
        if (chosen.some((l) => sameGameLegsCompete(l, next))) continue;
        dfs(i + 1, [...chosen, next]);
      }
    };
    dfs(0, []);
  }

  if (!best) {
    return { bet: null, reason: "Booster slate fallback: no 3 higher-rung angle legs @ one bookie." };
  }
  const winner: { legs: PickLeg[]; bookie: string; total: number } = best;
  const { p, fair, takeAt } = combinedPrice(winner.legs);
  const book = overlayForBookie(winner.legs, winner.bookie, catalog, index);
  const buildTotal = book.buildBookieTotal ?? book.bestBookieTotal;
  return {
    bet: {
      type: "booster",
      label: "Booster",
      variant: "slateAngle",
      legs: winner.legs.map((l: PickLeg) => l.id),
      combinedProbability: p,
      combinedFairPrice: fair,
      combinedTakeAt: takeAt,
      ...book,
      stakeUnits: officialStakeUnits("booster", buildTotal),
      summary: `${winner.legs.length} higher-rung angle legs slate-wide @ ${winner.bookie}`,
    },
    reason: "",
  };
}

function buildBooster(
  main: MultiBet,
  picks: PickLeg[],
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  minEdgeFraction = DEFAULT_MIN_EDGE,
  slateSize = 8,
  contingentIndex: Map<string, ContingentLegMeta> = new Map()
): { bet: MultiBet | null; reason: string; boostedLegs?: PickLeg[] } {
  const shownBookie = main.buildBookie ?? main.bestBookie;
  if (!shownBookie) {
    return { bet: null, reason: "Booster: Main Play missing bookie" };
  }
  const picksById = new Map(picks.map((p) => [p.id, p]));
  const mainLegs = main.legs
    .map((id) => picksById.get(id))
    .filter(Boolean) as PickLeg[];
  if (mainLegs.length !== main.legs.length) {
    return { bet: null, reason: "Booster leg missing" };
  }
  if (mainLegs.some(hasCheckNews)) {
    return { bet: null, reason: "Booster: Main Play leg has Check news" };
  }
  if (mainLegs.length > 0 && mainLegs.every((l) => l.market === "pts")) {
    return { bet: null, reason: "Booster: all-points Main Play not boosted" };
  }

  const stepFloors = slateSize <= 4 ? [2, 1] : [2];
  const bookieOrder = bookiesByCoverage(mainLegs, CARD_FEED_BOOKIES);

  let best:
    | { legs: PickLeg[]; bookie: string; stepped: number; combosTried: number }
    | null = null;
  let totalCombos = 0;
  let minStepped = stepFloors[stepFloors.length - 1]!;

  for (const floor of stepFloors) {
    minStepped = floor;
    let roundBest:
      | { legs: PickLeg[]; bookie: string; stepped: number; combosTried: number }
      | null = null;
    for (const bookie of bookieOrder) {
      const choicesByLeg = mainLegs.map((leg) =>
        boosterLegChoices(leg, bookie, catalog, index).choices
      );
      if (choicesByLeg.some((c) => !c.length)) continue;
      const picked = pickBoosterAtBookie(
        mainLegs,
        choicesByLeg,
        bookie,
        shownBookie,
        minEdgeFraction,
        floor,
        contingentIndex
      );
      if (!picked) continue;
      totalCombos += picked.combosTried;
      const total = comboProduct(picked.legs, bookie);
      const p = combinedProb(picked.legs);
      const surplus = edgeSurplus(total, 1 / p);
      if (
        !roundBest ||
        betterBoosterCandidate(
          { surplus, p, total },
          {
            surplus: edgeSurplus(
              comboProduct(roundBest.legs, roundBest.bookie),
              1 / combinedProb(roundBest.legs)
            ),
            p: combinedProb(roundBest.legs),
            total: comboProduct(roundBest.legs, roundBest.bookie),
          }
        )
      ) {
        roundBest = { legs: picked.legs, bookie, stepped: picked.stepped, combosTried: picked.combosTried };
      }
    }
    if (roundBest) {
      best = roundBest;
      break;
    }
  }

  if (!best) {
    const fallback = buildBoosterSlateAngleFallback(
      catalog.filter((p) => meetsFloor(p)),
      catalog,
      index,
      contingentIndex,
      minEdgeFraction,
      slateSize
    );
    if (fallback.bet) {
      pushMultiBuildTrace({
        type: "booster",
        eligible: picks.length,
        bestEdgePool: fallback.bet.legs.length,
        bestBookie: fallback.bet.buildBookie ?? fallback.bet.bestBookie ?? "",
        clashCandidates: 0,
        rangeCandidates: totalCombos,
        built: true,
        detail: "slate-angle fallback",
      });
      return {
        bet: fallback.bet,
        reason: "",
        boostedLegs: fallback.bet.legs
          .map((id) => picksById.get(id))
          .filter(Boolean) as PickLeg[],
      };
    }
    const reason = `Booster not built: no bookie with ${minStepped}+ stepped Main legs (${totalCombos} combos @ ${bookieOrder.join(", ") || shownBookie}). ${fallback.reason}`;
    pushMultiBuildTrace({
      type: "booster",
      eligible: mainLegs.length,
      bestEdgePool: 0,
      bestBookie: bookieOrder[0] ?? shownBookie,
      clashCandidates: 0,
      rangeCandidates: totalCombos,
      built: false,
      detail: reason,
    });
    return { bet: null, reason };
  }

  const boosted = best.legs;
  const bookie = best.bookie;
  const { p, fair, takeAt } = combinedPrice(boosted);
  const book = overlayForBookie(boosted, bookie, catalog, index);
  const triCandidates: PickLeg[][] = [];
  for (let i = 0; i < boosted.length - 2; i++) {
    for (let j = i + 1; j < boosted.length - 1; j++) {
      for (let k = j + 1; k < boosted.length; k++) {
        triCandidates.push([boosted[i], boosted[j], boosted[k]]);
      }
    }
  }
  const bestTreble = triCandidates.reduce(
    (mx, t) => Math.max(mx, comboProduct(t, bookie)),
    0
  );
  const trixieNote = bestTreble >= 60 ? " · Trixie if treble ≥60" : "";
  const buildTotal = book.buildBookieTotal ?? book.bestBookieTotal;

  pushMultiBuildTrace({
    type: "booster",
    eligible: mainLegs.length,
    bestEdgePool: best.stepped,
    bestBookie: bookie,
    clashCandidates: 0,
    rangeCandidates: totalCombos,
    built: true,
    detail: `${boosted.length} legs (${best.stepped} stepped) @ ${bookie} $${(buildTotal ?? 0).toFixed(2)}`,
  });

  return {
    bet: {
      type: "booster",
      label: "Booster",
      legs: boosted.map((l) => l.id),
      combinedProbability: p,
      combinedFairPrice: fair,
      combinedTakeAt: takeAt,
      ...book,
      stakeUnits: officialStakeUnits("booster", buildTotal),
      summary: `Main Play chain: +1 rung where offered (${best.stepped} stepped @ ${shownBookie})${trixieNote}`,
    },
    reason: "",
    boostedLegs: boosted,
  };
}

function findQ1Subset(
  teamKeys: string[],
  byTeam: Map<string, PickLeg[]>,
  minFair: number,
  maxFair: number,
  opts?: { minProbability?: number; safeOnly?: boolean }
): PickLeg[] | null {
  const candidates: PickLeg[][] = [];

  function dfs(ti: number, chosen: PickLeg[]) {
    if (chosen.length >= 3 && chosen.length <= 6) {
      const combo = combinedBetPrice(chosen);
      if (!multiHasClash(chosen)) {
        candidates.push([...chosen]);
      }
      if (chosen.length === 6) return;
    }
    if (chosen.length >= 6 || ti >= teamKeys.length) return;
    const key = teamKeys[ti];
    const legs = (byTeam.get(key) ?? []).filter((l) => {
      if (opts?.minProbability != null && l.probability < opts.minProbability) {
        return false;
      }
      if (opts?.safeOnly) return true;
      return l.fairPrice >= minFair && l.fairPrice <= maxFair;
    });
    dfs(ti + 1, chosen);
    for (const leg of legs.slice(0, 12)) {
      const next = [...chosen, leg];
      if (multiHasClash(next)) continue;
      dfs(ti + 1, next);
    }
  }
  dfs(0, []);

  if (!candidates.length) return null;
  const sortValue = maxFair <= 4 && minFair >= 2;
  candidates.sort((a, b) => {
    if (sortValue) {
      const pa = a.reduce((acc, l) => acc * l.probability, 1);
      const pb = b.reduce((acc, l) => acc * l.probability, 1);
      if (pb !== pa) return pb - pa;
    }
    const ca = combinedBetPrice(a);
    const cb = combinedBetPrice(b);
    if (cb !== ca) return cb - ca;
    return b.length - a.length;
  });
  return candidates[0];
}

function q1MultiFromLegs(
  legs: PickLeg[],
  variant: string | undefined,
  summary: string
): MultiBet {
  const { p, fair, takeAt } = combinedPrice(legs);
  const feed = bestFeedMultiQuote(legs);
  return {
    type: "q1Multi",
    label: LABELS.q1Multi,
    variant,
    legs: legs.map((l) => l.id),
    combinedProbability: p,
    combinedFairPrice: fair,
    combinedTakeAt: takeAt,
    bookieTotals: (feed
      ? multiBookieTotals(legs)
      : {}) as Record<string, number>,
    ...(feed
      ? {
          bestBookie: feed.bookie,
          bestBookieTotal: feed.total,
        }
      : {}),
    summary,
  };
}

function q1ExclusionSuffix(notes: string[]): string {
  if (!notes.length) return "";
  return ` · ${notes.length} Q1 leg(s) dropped (last-10 hit rate ≥20pp below model)`;
}

function bestQ1LegPerGame(
  picks: PickLeg[],
  minFair: number,
  logsByPlayer: Map<string, PlayerGameLog[]> | undefined,
  slateSize: number
): { leg: PickLeg; score: number }[] {
  const minMin = q1MultiMinMinutes(slateSize);
  const rows: { leg: PickLeg; score: number }[] = [];
  for (const l of picks) {
    if (
      !l.market.startsWith("q1") ||
      !l.starterEligible ||
      (l.projectedMinutes ?? 0) < minMin ||
      l.fairPrice < minFair ||
      !passesQ1MultiHitGapForSlate(l, slateSize) ||
      !officialAngleOk(l)
    ) {
      continue;
    }
    const logs = logsByPlayer?.get(l.playerId) ?? [];
    rows.push({ leg: l, score: q1MultiBlendP(l, logs) });
  }
  const byGame = new Map<string, { leg: PickLeg; score: number }>();
  for (const row of rows) {
    const key = row.leg.gameId;
    const cur = byGame.get(key);
    if (!cur || row.score > cur.score) byGame.set(key, row);
  }
  return [...byGame.values()].sort((a, b) => b.score - a.score);
}

function selectQ1MultiLegs(
  rankedGames: { leg: PickLeg; score: number }[],
  minLegs = 3
): PickLeg[] | null {
  if (rankedGames.length < minLegs) return null;
  const take = Math.min(6, rankedGames.length);
  return rankedGames.slice(0, take).map((r) => r.leg);
}

function buildQ1Multi(
  picks: PickLeg[],
  q1ExclusionNotes: string[] = [],
  logsByPlayer?: Map<string, PlayerGameLog[]>,
  slateSize = 8
): {
  bets: MultiBet[];
  coreNotBuiltReason: string;
} {
  const q1Pool = picks.filter((p) => !p.market.startsWith("q1") || !hasCheckNews(p));
  console.log(
    `multis filter [q1Multi]: ${formatQ1MultiFilterCounts(countQ1MultiFilters(q1Pool, MIN_LEG_FAIR))}`
  );
  const exSuffix = q1ExclusionSuffix(q1ExclusionNotes);
  const minFair = q1MultiMinFair(slateSize);
  const minQ1Games = q1MultiMinGames(slateSize);
  const minMin = q1MultiMinMinutes(slateSize);
  const gapPp = q1MultiHitGapPp(slateSize) * 100;
  const coreRanked = bestQ1LegPerGame(q1Pool, minFair, logsByPlayer, slateSize);
  const dropNotes: string[] = [];
  for (const l of q1Pool.filter((p) => p.market.startsWith("q1"))) {
    const why = q1LegDropReason(l, slateSize);
    if (why) dropNotes.push(`${l.playerName} ${l.market}: ${why}`);
  }
  const dropSuffix =
    dropNotes.length > 0
      ? ` · drops: ${dropNotes.slice(0, 6).join("; ")}${dropNotes.length > 6 ? "…" : ""}`
      : "";
  const thinPool = `Only ${coreRanked.length} games with Q1 fair ≥${minFair.toFixed(2)} (${minMin}+ min, −${gapPp.toFixed(0)}pp, need ${minQ1Games}–6)`;
  if (coreRanked.length < minQ1Games) {
    return {
      bets: [],
      coreNotBuiltReason: thinPool + exSuffix + dropSuffix,
    };
  }

  const bets: MultiBet[] = [];
  let coreNotBuiltReason = `No Q1 Multi (blend p rank, 1/game, 3–6 legs)${exSuffix}`;

  const core = selectQ1MultiLegs(coreRanked, minQ1Games);
  if (core) {
    bets.push(
      q1MultiFromLegs(
        core,
        undefined,
        "Q1 Multi: 0.3 model + 0.4 L10 + 0.3 L5 Q1; Take fair×1.08"
      )
    );
    coreNotBuiltReason = "";
    pushMultiBuildTrace({
      type: "q1Multi",
      eligible: coreRanked.length,
      bestEdgePool: core.length,
      clashCandidates: 0,
      rangeCandidates: 1,
      built: true,
      detail: "fair×1.08 take-at (no AU Q1 feed)",
    });
  }

  if (!bets.length) {
    pushMultiBuildTrace({
      type: "q1Multi",
      eligible: coreRanked.length,
      bestEdgePool: 0,
      clashCandidates: 0,
      rangeCandidates: 0,
      built: false,
      detail: thinPool,
    });
  }

  return { bets, coreNotBuiltReason };
}

function gameCrossLabel(game: SlateGame): string {
  return slateMatchupAbbrev(game);
}

function buildCrossGameSgm(
  picks: PickLeg[],
  _minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  slateGames: SlateGame[]
): {
  bet: MultiBet | null;
  bets?: MultiBet[];
  candidates: MultiBet[];
  reason: string;
} {
  const structural = picks.filter((l) => crossGameStructuralLeg(l));
  const eligibleUnique = structural.length;

  const slate =
    slateGames.length > 0
      ? slateGames
      : [...new Set(structural.map((l) => l.gameId))].map(
          (id) =>
            ({
              id,
              awayTeam: id,
              homeTeam: "",
              homeTeamId: "",
              awayTeamId: "",
              startTime: "",
              startTimeSydney: "",
              homeB2B: false,
              awayB2B: false,
              status: "scheduled",
            }) as SlateGame
        );

  if (slate.length === 1) {
    const reason = "Cross-game SGM not built: single-game slate";
    pushMultiBuildTrace({
      type: "crossGameSgm",
      eligible: eligibleUnique,
      bestEdgePool: 0,
      clashCandidates: 0,
      rangeCandidates: 0,
      built: false,
      detail: reason,
    });
    return { bet: null, candidates: [], reason };
  }

  type CrossCand = {
    legs: PickLeg[];
    bookie: string;
    p: number;
    total: number;
    groups: CrossGameSgmGroup[];
    gamesIncluded: number;
    gamesCovered: number;
  };
  let bestAcross: CrossCand | null = null;
  const crossRanked: CrossCand[] = [];
  let maxPool = 0;
  let maxPoolBookie = "";

  for (const bookie of crossGameBookieOrder(structural)) {
    const byGame = new Map<string, PickLeg[]>();
    for (const l of structural) {
      const priced = priceCrossGameLegAtBookie(l, bookie, catalog, index);
      if (!priced) continue;
      const arr = byGame.get(l.gameId) ?? [];
      arr.push(priced);
      byGame.set(l.gameId, arr);
    }
    const pricedCount = [...byGame.values()].reduce((n, arr) => n + arr.length, 0);
    if (pricedCount > maxPool) {
      maxPool = pricedCount;
      maxPoolBookie = bookie;
    }

    const minGames = crossGameMinCovered(slate.length);
    let gamesCovered = 0;
    for (const game of slate) {
      const pool = structural.filter((l) => l.gameId === game.id);
      if (pool.some((l) => crossGameHasBookieCoverage(l, bookie, catalog, index))) {
        gamesCovered += 1;
      }
    }
    if (gamesCovered < minGames) continue;

    const groups: CrossGameSgmGroup[] = [];
    const assembled: PickLeg[] = [];
    let gamesIncluded = 0;

    for (const game of slate) {
      const gid = game.id;
      const pool = (byGame.get(gid) ?? []).sort(sortLegs);
      const label = gameCrossLabel(game);
      const subset = pickCrossGameLegsForGame(pool.slice(0, 24));
      if (!subset?.length) {
        groups.push({
          gameId: gid,
          status: "excluded",
          legs: [],
          excludedReason: crossGameExcludedReason(label, bookie, pool.length),
        });
        continue;
      }
      gamesIncluded += 1;
      groups.push({
        gameId: gid,
        status: "included",
        legs: subset.map((l) => l.id),
      });
      assembled.push(...subset);
    }

    if (!assembled.length) continue;
    const trimmed =
      assembled.length > CROSS_SGM_MAX_LEGS
        ? assembled.slice(0, CROSS_SGM_MAX_LEGS)
        : assembled;
    const total = comboProduct(trimmed, bookie);
    const p = combinedProb(trimmed);
    const ev = p * total;
    const better =
      !bestAcross ||
      gamesCovered > bestAcross.gamesCovered ||
      (gamesCovered === bestAcross.gamesCovered &&
        (ev > bestAcross.p * bestAcross.total + 1e-12 ||
          (Math.abs(ev - bestAcross.p * bestAcross.total) < 1e-9 &&
            (gamesIncluded > bestAcross.gamesIncluded ||
              (gamesIncluded === bestAcross.gamesIncluded &&
                (total > bestAcross.total ||
                  (Math.abs(total - bestAcross.total) < 1e-9 &&
                    betterBookiePick(bestAcross, p, total))))))));
    const row = { legs: trimmed, bookie, p, total, groups, gamesIncluded, gamesCovered };
    crossRanked.push(row);
    if (better) {
      bestAcross = row;
    }
  }

  if (!bestAcross) {
    let missDetail = "";
    const tryBookie = maxPoolBookie || bookiesByCoverage(structural, CARD_FEED_BOOKIES)[0] || "";
    if (tryBookie) {
      const missing: string[] = [];
      for (const game of slate) {
        const pool = structural.filter((l) => l.gameId === game.id);
        const ok = pool.some((l) =>
          crossGameHasBookieCoverage(l, tryBookie, catalog, index)
        );
        if (!ok) missing.push(gameCrossLabel(game));
      }
      if (missing.length) {
        missDetail = `; missing @ ${tryBookie}: ${missing.join(", ")}`;
      }
    }
    const perGame: MultiBet[] = [];
    for (const game of slate) {
      const gid = game.id;
      const pool = structural.filter((l) => l.gameId === gid);
      if (!pool.length) continue;
      let bestPair: { legs: PickLeg[]; bookie: string; total: number } | null = null;
      for (const bookie of bookiesByCoverage(pool, CARD_FEED_BOOKIES)) {
        const priced: PickLeg[] = [];
        for (const l of pool) {
          const p = priceCrossGameLegAtBookie(l, bookie, catalog, index);
          if (p) priced.push(p);
        }
        const pair = pickBestCrossGameLegPair(priced);
        if (!pair?.length || pair.length < 2) continue;
        const total = comboProduct(pair, bookie);
        if (!bestPair || total > bestPair.total) {
          bestPair = { legs: pair, bookie, total };
        }
      }
      if (!bestPair) continue;
      const label = gameCrossLabel(game);
      const priced = combinedPrice(bestPair.legs);
      perGame.push({
        type: "crossGameSgm",
        label: "Cross-Game SGM Multi",
        variant: label,
        legs: bestPair.legs.map((l) => l.id),
        combinedProbability: priced.p,
        combinedFairPrice: priced.fair,
        combinedTakeAt: priced.takeAt,
        ...overlayForBookie(
          bestPair.legs,
          bestPair.bookie,
          catalog,
          index,
          (leg, b) => qualifiesCrossGameSgmLeg(leg, b, catalog, index)
        ),
        crossGameGroups: [
          {
            gameId: gid,
            status: "included",
            legs: bestPair.legs.map((l) => l.id),
          },
        ],
        summary: `2-leg ${label} @ ${bestPair.bookie}`,
      });
    }
    if (perGame.length) {
      pushMultiBuildTrace({
        type: "crossGameSgm",
        eligible: eligibleUnique,
        bestEdgePool: perGame.length,
        bestBookie: perGame[0]?.bestBookie ?? "",
        clashCandidates: 0,
        rangeCandidates: perGame.length,
        built: true,
        detail: `${perGame.length} per-game SGMs (mixed bookies)`,
      });
      return {
        bet: perGame[0]!,
        bets: perGame,
        candidates: perGame,
        reason: "",
      };
    }

    const minGamesNote = crossGameMinCovered(slate.length);
    const reason = `Cross-game SGM not built: fewer than ${minGamesNote} games priced at one bookie${missDetail ? missDetail.replace("; missing @", " — missing at") : "."}`;
    pushMultiBuildTrace({
      type: "crossGameSgm",
      eligible: eligibleUnique,
      bestEdgePool: maxPool,
      bestBookie: maxPoolBookie,
      clashCandidates: 0,
      rangeCandidates: 0,
      built: false,
      detail: reason,
    });
    return { bet: null, candidates: [], reason };
  }

  crossRanked.sort(
    (a, b) =>
      b.gamesIncluded - a.gamesIncluded ||
      b.total - a.total ||
      b.legs.length - a.legs.length
  );
  const seenCross = new Set<string>();
  const crossCandidates: MultiBet[] = [];
  for (const row of crossRanked) {
    const key = row.legs
      .map((l) => l.id)
      .sort()
      .join("|");
    if (seenCross.has(key)) continue;
    seenCross.add(key);
    const oneLeg = row.groups.filter(
      (g) => g.status === "included" && g.legs.length === 1
    ).length;
    const note =
      oneLeg > 0
        ? ` (${oneLeg} game${oneLeg > 1 ? "s" : ""} @ 1 leg — no clash-free pair)`
        : "";
    const priced = combinedPrice(row.legs);
    crossCandidates.push({
      type: "crossGameSgm",
      label: "Cross-Game SGM Multi",
      legs: row.legs.map((l) => l.id),
      combinedProbability: priced.p,
      combinedFairPrice: priced.fair,
      combinedTakeAt: priced.takeAt,
      ...overlayForBookie(
        row.legs,
        row.bookie,
        catalog,
        index,
        (leg, b) => qualifiesCrossGameSgmLeg(leg, b, catalog, index)
      ),
      crossGameGroups: row.groups,
      summary: `${row.gamesCovered} games @ ${row.bookie}${note}`,
    });
  }

  const { p, fair, takeAt } = combinedPrice(bestAcross.legs);
  const oneLegGames = bestAcross.groups.filter(
    (g) => g.status === "included" && g.legs.length === 1
  ).length;
  const oneLegNote =
    oneLegGames > 0
      ? ` (${oneLegGames} game${oneLegGames > 1 ? "s" : ""} @ 1 leg — no clash-free pair)`
      : "";

  pushMultiBuildTrace({
    type: "crossGameSgm",
    eligible: eligibleUnique,
    bestEdgePool: maxPool,
    bestBookie: bestAcross.bookie,
    clashCandidates: 0,
    rangeCandidates: bestAcross.gamesIncluded,
    built: true,
    detail: `${bestAcross.legs.length} legs @ ${bestAcross.bookie} $${bestAcross.total.toFixed(2)}`,
  });

  const bet: MultiBet = {
    type: "crossGameSgm",
    label: "Cross-Game SGM Multi",
    legs: bestAcross.legs.map((l) => l.id),
    combinedProbability: p,
    combinedFairPrice: fair,
    combinedTakeAt: takeAt,
    ...overlayForBookie(
      bestAcross.legs,
      bestAcross.bookie,
      catalog,
      index,
      (leg, bookie) => qualifiesCrossGameSgmLeg(leg, bookie, catalog, index)
    ),
    crossGameGroups: bestAcross.groups,
    summary: `${bestAcross.gamesCovered} games @ ${bestAcross.bookie}${oneLegNote}`,
  };
  return {
    bet,
    candidates: crossCandidates.length ? crossCandidates : [bet],
    reason: "",
  };
}

function buildBoostSgm(
  picks: PickLeg[],
  minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  slateGames: SlateGame[]
): { bet: MultiBet | null; reason: string } {
  const { bet, reason, picked } = buildBestSgmMultiFromTab(
    slateGames,
    picks,
    minEdgeFraction,
    catalog,
    index
  );
  pushMultiBuildTrace({
    type: "boostSgm",
    eligible: picks.length,
    bestEdgePool: picked ? picked.card.legs.length : 0,
    bestBookie: picked?.card.bestBookie ?? "",
    clashCandidates: 0,
    rangeCandidates: slateGames.length,
    built: bet != null,
    detail: bet
      ? picked
        ? `${picked.card.legs.length} legs @ ${picked.card.bestBookie} $${picked.card.bestTotal.toFixed(2)} (${picked.style})`
        : `${bet.legs.length} angle legs @ ${bet.bestBookie} $${(bet.bestBookieTotal ?? 0).toFixed(2)}`
      : reason,
  });
  return { bet, reason };
}

const LONGSHOT_MARKET_RANK: Record<string, number> = {
  reb: 3,
  ast: 2,
  pts: 1,
};

function longshotCalibratedFair(leg: PickLeg): number {
  const p = leg.probability;
  if (!(p > 0)) return 0;
  return Math.round((1 / p) * 100) / 100;
}

function longshotCalibratedEdgeFraction(leg: PickLeg, bookie: string): number {
  const price = legPriceAtBookie(leg, bookie);
  const fair = longshotCalibratedFair(leg);
  if (price == null || price <= 1 || fair <= 1) return -1;
  return price / fair - 1;
}

function longshotCalibratedEv(leg: PickLeg, bookie: string): number {
  const price = legPriceAtBookie(leg, bookie);
  if (price == null || price <= 1) return -1;
  return leg.probability * price - 1;
}

function longshotStarterOrMinutesRiser(leg: PickLeg): boolean {
  if (leg.starterEligible === true) return true;
  return cappedStarterProductionOk(leg);
}

function longshotHitLineTwiceInLast10(leg: PickLeg): boolean {
  const vals = leg.lastTenStatValues ?? [];
  if (vals.length < 4) return false;
  const hits = vals.filter((v) => v != null && Number.isFinite(v) && v >= leg.line).length;
  return hits >= 2;
}

function qualifiesLongshotSingleLegAt(
  leg: PickLeg,
  bookie: string,
  contingentIndex: Map<string, ContingentLegMeta>,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  slate: SlateGame[],
  injuries: import("./types.js").InjuryEntry[],
  pecking?: import("./angle-first-official.js").AngleFirstContext
): boolean {
  if (leg.market === "3pm" || leg.market.startsWith("q1")) return false;
  if (!isQualifyingMainPlayAngleLeg(leg)) return false;
  if (!longshotStarterOrMinutesRiser(leg)) return false;
  if (!longshotHitLineTwiceInLast10(leg)) return false;
  if (hasCheckNews(leg) || leg.tags.includes("Price only")) return false;
  if (!passesFormGuard(leg)) return false;
  if (leg.questionable || leg.questionableUsageBlocked === true) return false;
  if (gateLineViolation(leg, false)) return false;
  const guard = playbookGuardrailOk({
    leg,
    injuries,
    slate,
    pecking,
    playRelievesPecking: isQualifyingMainPlayAngleLeg(leg),
  });
  if (!guard.ok) return false;
  if (builderLegHasAntiBet(leg)) return false;
  if (!builderLegHasMyBookiePrice(leg, bookie)) return false;
  const meta = contingentIndex.get(leg.id);
  if (meta?.meetsBuilder && !contingentBlendedMeetsCardPrice(leg, bookie, meta)) {
    return false;
  }
  const priced = asBookieLeg(leg, bookie, catalog, index);
  if (!priced) return false;
  const price = legPriceAtBookie(priced, bookie);
  if (
    price == null ||
    price + 1e-9 < LONGSHOT_LEG_PRICE_MIN ||
    price > LONGSHOT_LEG_PRICE_MAX + 1e-9
  ) {
    return false;
  }
  if (
    longshotCalibratedEdgeFraction(priced, bookie) + 1e-9 <
    LONGSHOT_MIN_CALIBRATED_EDGE
  ) {
    return false;
  }
  return legPassesNearLineCardRungLimit(
    priced,
    "longshotPerGameSgm",
    bookie,
    catalog,
    index,
    longshotCalibratedEdgeFraction
  );
}

function compareLongshotSingleCandidates(
  a: { leg: PickLeg; bookie: string; ev: number },
  b: { leg: PickLeg; bookie: string; ev: number }
): number {
  const evDiff = b.ev - a.ev;
  if (Math.abs(evDiff) > 0.02 + 1e-9) return evDiff;
  const ma = LONGSHOT_MARKET_RANK[a.leg.market] ?? 0;
  const mb = LONGSHOT_MARKET_RANK[b.leg.market] ?? 0;
  if (mb !== ma) return mb - ma;
  const edgeB = longshotCalibratedEdgeFraction(b.leg, b.bookie);
  const edgeA = longshotCalibratedEdgeFraction(a.leg, a.bookie);
  return edgeB - edgeA;
}

function buildLongshot(
  picks: PickLeg[],
  _minEdgeFraction: number,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  _slateSize = 8,
  contingentIndex: Map<string, ContingentLegMeta> = new Map(),
  slateGames: SlateGame[] = []
): { bets: MultiBet[]; candidates: MultiBet[]; reason: string } {
  const ctx = getAngleFirstContext();
  const injuries = ctx?.injuries ?? [];
  const pool = picks.filter(
    (l) => playbookPlayFromLeg(l) != null && !l.market.startsWith("q1")
  );
  const ranked: { leg: PickLeg; bookie: string; price: number; ev: number }[] = [];
  const bookies = bookiesByCoverage(pool, CARD_FEED_BOOKIES);

  for (const bookie of bookies) {
    for (const leg of pool) {
      if (
        !qualifiesLongshotSingleLegAt(
          leg,
          bookie,
          contingentIndex,
          catalog,
          index,
          slateGames,
          injuries,
          ctx ?? undefined
        )
      ) {
        continue;
      }
      const priced = asBookieLeg(leg, bookie, catalog, index);
      if (!priced) continue;
      const price = legPriceAtBookie(priced, bookie);
      if (price == null) continue;
      ranked.push({
        leg: priced,
        bookie,
        price,
        ev: longshotCalibratedEv(priced, bookie),
      });
    }
  }

  ranked.sort(compareLongshotSingleCandidates);

  const notBuiltReason = `Longshot not built: need confirmed/projected starter, 2+ hits at line in last 10, current angle, and price above corrected fair ($${LONGSHOT_LEG_PRICE_MIN}–$${LONGSHOT_LEG_PRICE_MAX}, ${Math.round(LONGSHOT_MIN_CALIBRATED_EDGE * 100)}%+ edge).`;

  if (!ranked.length) {
    pushMultiBuildTrace({
      type: "longshot",
      eligible: pool.length,
      bestEdgePool: 0,
      clashCandidates: 0,
      rangeCandidates: 0,
      built: false,
      detail: notBuiltReason,
    });
    return { bets: [], candidates: [], reason: notBuiltReason };
  }

  const longshotCandidates: MultiBet[] = ranked.slice(0, 8).map((c) => {
    const priced = combinedPrice([c.leg]);
    return {
      type: "longshot",
      label: "Longshot",
      legs: [c.leg.id],
      combinedProbability: priced.p,
      combinedFairPrice: priced.fair,
      combinedTakeAt: priced.takeAt,
      ...overlayForBookie([c.leg], c.bookie, catalog, index),
      summary: `1 leg · ${c.leg.playerName} ${c.leg.market} @ ${c.bookie} $${c.price.toFixed(2)}`,
    };
  });

  const best = ranked[0]!;
  const bets: MultiBet[] = [longshotCandidates[0]!];

  pushMultiBuildTrace({
    type: "longshot",
    eligible: pool.length,
    bestEdgePool: ranked.length,
    clashCandidates: 0,
    rangeCandidates: ranked.length,
    built: true,
    detail: `1 leg @ ${best.bookie} · ${best.leg.playerName} ${best.leg.market} $${best.price.toFixed(2)}`,
  });

  return { bets, candidates: longshotCandidates, reason: "" };
}