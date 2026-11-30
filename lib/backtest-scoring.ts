import type { HistoryLeg, MultiBet, PickLeg, SlateGame } from "./types.js";
import type { EvidenceBucketTotals } from "./evidence-file.js";
import { emptyEvidenceBucketTotals } from "./evidence-file.js";
import {
  evidenceBucketForClassification,
  historyLegHit,
  matchHistoryToPick,
  settledAngleRows,
  type SettledAngleRow,
} from "./angle-history-mapper.js";
import { buildAngleFirstContext, classifyLegAngleFirst } from "./angle-first-official.js";
import { settleMultiLegs, type CardLegResult } from "./settle-core.js";
import { officialStakeUnits } from "./pricing-config.js";
import { freezeLegTier, type LegTier } from "./leg-tier.js";
import { priceBucketLabel } from "./backtest-placebo.js";
import type { SlicePriceMix } from "./backtest-slice-baseline.js";
import { bumpPriceBucketCount } from "./backtest-slice-baseline.js";
import { readHistoryOddsMap } from "./history-odds-map.js";
import { readJsonLocalOrBranch } from "./backtest-data-read.js";
import { readHistorySlate } from "./history-slate.js";
import { gameIdsFromArchives } from "./history-odds-from-archive.js";
import { historyQuotePrice } from "./history-odds-quote.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { officialCardSettlementForSlate } from "./backtest-official-settlement.js";
import { OFFICIAL_CARD_TYPES, type OfficialCardType } from "./backtest-official-card-types.js";

export { OFFICIAL_CARD_TYPES, type OfficialCardType };

export function officialCardSelectionFingerprint(multis: MultiBet[]): string {
  const parts: string[] = [];
  for (const type of OFFICIAL_CARD_TYPES) {
    const bet = multis.find((m) => m.type === type);
    parts.push(`${type}:${bet ? [...bet.legs].sort().join("|") : ""}`);
  }
  return parts.join(";");
}

export function countOfficialCardBets(multis: MultiBet[]): number {
  return OFFICIAL_CARD_TYPES.filter((t) => multis.some((m) => m.type === t)).length;
}

export { cardLegResultForId } from "./backtest-official-settlement.js";

export function officialCardPnlFromHistory(input: {
  date: string;
  multis: MultiBet[];
  picks: PickLeg[];
  historyLegs: HistoryLeg[];
  settledRows?: SettledAngleRow[];
}): { units: number; bets: number } {
  const s = officialCardSettlementForSlate(input);
  return { units: s.units, bets: s.settledBetCount };
}

export { officialCardSettlementForSlate };

export function pickHasHistoricalOrPublishedPrice(
  leg: PickLeg,
  allOddsMap: Map<string, Record<string, number>> | null
): boolean {
  if (leg.bestPrice != null && leg.bestPrice > 1) return true;
  if (leg.bookiePrices && Object.values(leg.bookiePrices).some((p) => p > 1)) return true;
  if (!allOddsMap) return false;
  const key = `${leg.playerName}|${leg.market}|${leg.line}`;
  const books = allOddsMap.get(key);
  return Boolean(books && Object.values(books).some((p) => p > 1));
}

export type ValueLegAccumulator = {
  profit: number;
  stake: number;
  legs: number;
  hits: number;
  unpricedExcluded: number;
};

export function emptyValueLegAccumulator(): ValueLegAccumulator {
  return { profit: 0, stake: 0, legs: 0, hits: 0, unpricedExcluded: 0 };
}

export function accumulatePlaybookTaggedLegRow(
  acc: ValueLegAccumulator,
  row: SettledAngleRow,
  pick: PickLeg | undefined,
  quote: { price: number } | null
): void {
  if (row.result === "other" || !row.matchedPick || !pick) return;
  if (!pick.tags.some((t) => t.startsWith("playbook:"))) return;
  if (!quote || quote.price <= 1) {
    acc.unpricedExcluded += 1;
    return;
  }
  acc.legs += 1;
  acc.stake += 1;
  if (row.result === "hit") acc.hits += 1;
  acc.profit += row.result === "hit" ? quote.price - 1 : -1;
}

export function accumulateValueLegRow(
  acc: ValueLegAccumulator,
  row: SettledAngleRow,
  pick: PickLeg | undefined,
  priced: boolean
): void {
  if (row.result === "other" || !row.matchedPick || !pick) return;
  if (!priced) {
    acc.unpricedExcluded += 1;
    return;
  }
  if (!pick.bestPrice || pick.bestPrice <= 1) {
    acc.unpricedExcluded += 1;
    return;
  }
  const ev = pick.probability * pick.bestPrice - 1;
  if (ev < 0.08 - 1e-9) return;
  acc.legs += 1;
  acc.stake += 1;
  acc.profit += row.profitUnits;
  if (row.result === "hit") acc.hits += 1;
}

export function finalizeValueLegAccumulator(acc: ValueLegAccumulator): {
  roi: number;
  hitRate: number;
  legs: number;
  unpricedExcluded: number;
} {
  return {
    roi: acc.stake ? acc.profit / acc.stake : 0,
    hitRate: acc.legs ? acc.hits / acc.legs : 0,
    legs: acc.legs,
    unpricedExcluded: acc.unpricedExcluded,
  };
}

export type BacktestBucketViews = {
  officialCard: EvidenceBucketTotals;
  allPicks: EvidenceBucketTotals;
  allPriced: EvidenceBucketTotals;
  valueEv8: EvidenceBucketTotals;
  highProb: EvidenceBucketTotals;
  byTier: Record<LegTier, EvidenceBucketTotals>;
  byAngle: Record<"ABSENCE" | "ROLE" | "PRICE_ONLY", EvidenceBucketTotals>;
  bestSgm: EvidenceBucketTotals;
  sgmsTab: EvidenceBucketTotals;
  unpricedExcluded: number;
  priceMixByTier: Record<LegTier, SlicePriceMix>;
  priceMixByAngle: Record<"ABSENCE" | "ROLE" | "PRICE_ONLY", SlicePriceMix>;
  priceMixValueEv8: SlicePriceMix;
  priceMixOfficial: SlicePriceMix;
  priceMixAllPriced: SlicePriceMix;
};

function bumpTotals(
  t: EvidenceBucketTotals,
  hit: boolean,
  modelP: number,
  profit: number
): void {
  t.legs += 1;
  if (hit) t.hits += 1;
  t.roi += profit;
  t.avgModelP += modelP;
}

function finalizeTotals(t: EvidenceBucketTotals): void {
  t.hitRate = t.legs ? t.hits / t.legs : 0;
  t.avgModelP = t.legs ? t.avgModelP / t.legs : 0;
}

export function emptyBacktestBucketViews(): BacktestBucketViews {
  const tier = (): Record<LegTier, EvidenceBucketTotals> => ({
    radiant: emptyEvidenceBucketTotals(),
    diamond: emptyEvidenceBucketTotals(),
    bronze: emptyEvidenceBucketTotals(),
    none: emptyEvidenceBucketTotals(),
  });
  return {
    officialCard: emptyEvidenceBucketTotals(),
    allPicks: emptyEvidenceBucketTotals(),
    allPriced: emptyEvidenceBucketTotals(),
    valueEv8: emptyEvidenceBucketTotals(),
    highProb: emptyEvidenceBucketTotals(),
    byTier: tier(),
    byAngle: {
      ABSENCE: emptyEvidenceBucketTotals(),
      ROLE: emptyEvidenceBucketTotals(),
      PRICE_ONLY: emptyEvidenceBucketTotals(),
    },
    bestSgm: emptyEvidenceBucketTotals(),
    sgmsTab: emptyEvidenceBucketTotals(),
    unpricedExcluded: 0,
    priceMixByTier: {
      radiant: {},
      diamond: {},
      bronze: {},
      none: {},
    },
    priceMixByAngle: {
      ABSENCE: {},
      ROLE: {},
      PRICE_ONLY: {},
    },
    priceMixValueEv8: {},
    priceMixOfficial: {},
    priceMixAllPriced: {},
  };
}

function bumpSlicePrice(mix: SlicePriceMix, price: number | undefined): void {
  bumpPriceBucketCount(mix, price);
}

export function accumulateSlateBucketMetrics(input: {
  views: BacktestBucketViews;
  multis: MultiBet[];
  picks: PickLeg[];
  rows: SettledAngleRow[];
  allOddsMap: Map<string, Record<string, number>> | null;
  injuries?: import("./types.js").InjuryEntry[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
}): void {
  const pickById = new Map(input.picks.map((p) => [p.id, p]));
  const ctx = buildAngleFirstContext({
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  });

  const officialLegIds = new Set<string>();
  for (const type of OFFICIAL_CARD_TYPES) {
    const bet = input.multis.find((m) => m.type === type);
    if (bet) for (const id of bet.legs) officialLegIds.add(id);
  }

  for (const row of input.rows) {
    if (row.result === "other" || !row.matchedPick) continue;
    const pick = pickById.get(row.id);
    if (!pick) continue;
    const priced = pickHasHistoricalOrPublishedPrice(pick, input.allOddsMap);
    if (!priced) {
      input.views.unpricedExcluded += 1;
      continue;
    }
    const hit = row.result === "hit";
    const bookie = pick.bestBookie ?? "";
    const tier = freezeLegTier(pick, bookie);
    const cls = classifyLegAngleFirst(pick, ctx);
    const bucket = evidenceBucketForClassification(cls);
    const angleKey =
      bucket === "ABSENCE" ? "ABSENCE" : bucket === "ROLE" ? "ROLE" : "PRICE_ONLY";

    bumpTotals(input.views.allPicks, hit, row.modelP, row.profitUnits);
    bumpTotals(input.views.allPriced, hit, row.modelP, row.profitUnits);
    bumpTotals(input.views.byTier[tier], hit, row.modelP, row.profitUnits);
    bumpTotals(input.views.byAngle[angleKey], hit, row.modelP, row.profitUnits);
    bumpSlicePrice(input.views.priceMixAllPriced, pick.bestPrice);
    bumpSlicePrice(input.views.priceMixByTier[tier], pick.bestPrice);
    bumpSlicePrice(input.views.priceMixByAngle[angleKey], pick.bestPrice);

    if (pick.bestPrice && pick.bestPrice > 1) {
      const ev = pick.probability * pick.bestPrice - 1;
      if (ev >= 0.08 - 1e-9) {
        bumpTotals(input.views.valueEv8, hit, row.modelP, row.profitUnits);
        bumpSlicePrice(input.views.priceMixValueEv8, pick.bestPrice);
      }
      if (pick.bestPrice >= pick.fairPrice - 1e-6) {
        bumpTotals(input.views.highProb, hit, row.modelP, row.profitUnits);
      }
    }

    if (officialLegIds.has(pick.id)) {
      bumpTotals(input.views.officialCard, hit, row.modelP, row.profitUnits);
      bumpSlicePrice(input.views.priceMixOfficial, pick.bestPrice);
    }
  }

  const boost = input.multis.find((m) => m.type === "boostSgm");
  if (boost) {
    for (const id of boost.legs) {
      const row = input.rows.find((r) => r.id === id);
      const pick = pickById.get(id);
      if (!row || row.result === "other" || !pick) continue;
      if (!pickHasHistoricalOrPublishedPrice(pick, input.allOddsMap)) continue;
      bumpTotals(
        input.views.bestSgm,
        row.result === "hit",
        row.modelP,
        row.profitUnits
      );
    }
  }

  const sgmTypes = new Set(["boostSgm", "crossGameSgm", "doubleUp"]);
  for (const m of input.multis.filter((b) => sgmTypes.has(b.type))) {
    for (const id of m.legs) {
      const row = input.rows.find((r) => r.id === id);
      const pick = pickById.get(id);
      if (!row || row.result === "other" || !pick) continue;
      if (!pickHasHistoricalOrPublishedPrice(pick, input.allOddsMap)) continue;
      bumpTotals(
        input.views.sgmsTab,
        row.result === "hit",
        row.modelP,
        row.profitUnits
      );
    }
  }
}

export function finalizeBacktestBucketViews(views: BacktestBucketViews): void {
  finalizeTotals(views.officialCard);
  finalizeTotals(views.allPicks);
  finalizeTotals(views.allPriced);
  finalizeTotals(views.valueEv8);
  finalizeTotals(views.highProb);
  finalizeTotals(views.bestSgm);
  finalizeTotals(views.sgmsTab);
  for (const t of Object.values(views.byTier)) finalizeTotals(t);
  for (const t of Object.values(views.byAngle)) finalizeTotals(t);
}

function slateForHistoricalCoverage(dataRoot: string, date: string): SlateGame[] {
  try {
    return readJsonLocalOrBranch<SlateGame[]>(dataRoot, `public/data/${date}/slate.json`);
  } catch {
    return readHistorySlate(dataRoot, date) ?? [];
  }
}

function pickHasOnlyHistoricalPrice(
  leg: PickLeg,
  hist: Map<string, Record<string, HistoryOddsQuote>>
): boolean {
  const key = `${leg.playerName}|${leg.market}|${leg.line}`;
  const books = hist.get(key);
  return Boolean(books && Object.values(books).some((q) => historyQuotePrice(q) > 1));
}

/** Coverage from history/<date>/odds.json only (no published-pick fallback). */
export function historicalOddsGameCoverage(
  dates: string[],
  dataRoot: string
): { pct: number; gamesTotal: number; gamesCovered: number } {
  let gamesTotal = 0;
  let gamesCovered = 0;
  for (const date of dates) {
    const slate = slateForHistoricalCoverage(dataRoot, date);
    if (!slate.length) continue;
    gamesTotal += slate.length;
    const hist = readHistoryOddsMap(dataRoot, date);
    if (!hist || hist.size === 0) continue;
    let picks: PickLeg[] = [];
    try {
      picks = readJsonLocalOrBranch<PickLeg[]>(dataRoot, `public/data/${date}/picks.json`);
    } catch {
      picks = [];
    }
    const archivedGameIds = gameIdsFromArchives(dataRoot, date);
    for (const g of slate) {
      const gamePicks = picks.filter((p) => p.gameId === g.id);
      const priced =
        gamePicks.length > 0
          ? gamePicks.some((p) => pickHasOnlyHistoricalPrice(p, hist))
          : archivedGameIds.has(g.id);
      if (priced) gamesCovered += 1;
    }
  }
  const pct = gamesTotal ? gamesCovered / gamesTotal : 0;
  return { pct, gamesTotal, gamesCovered };
}

export function oddsCoverageForDates(
  dates: string[],
  dataRoot: string
): { pct: number; gamesTotal: number; gamesCovered: number } {
  let gamesTotal = 0;
  let gamesCovered = 0;
  for (const date of dates) {
    let slate: SlateGame[] = [];
    try {
      slate = readJsonLocalOrBranch<SlateGame[]>(dataRoot, `public/data/${date}/slate.json`);
    } catch {
      continue;
    }
    gamesTotal += slate.length;
    const hist = readHistoryOddsMap(dataRoot, date);
    let picks: PickLeg[] = [];
    try {
      picks = readJsonLocalOrBranch<PickLeg[]>(dataRoot, `public/data/${date}/picks.json`);
    } catch {
      picks = [];
    }
    const picksByGame = new Map<string, PickLeg[]>();
    for (const p of picks) {
      const list = picksByGame.get(p.gameId) ?? [];
      list.push(p);
      picksByGame.set(p.gameId, list);
    }
    for (const g of slate) {
      if (hist && hist.size > 0) {
        gamesCovered += 1;
        continue;
      }
      const gamePicks = picksByGame.get(g.id) ?? [];
      const priced = gamePicks.some(
        (p) =>
          (p.bestPrice != null && p.bestPrice > 1) ||
          (p.bookiePrices && Object.values(p.bookiePrices).some((x) => x > 1))
      );
      if (priced) gamesCovered += 1;
    }
  }
  const pct = gamesTotal ? gamesCovered / gamesTotal : 0;
  return { pct, gamesTotal, gamesCovered };
}

export { settledAngleRows, matchHistoryToPick, historyLegHit };