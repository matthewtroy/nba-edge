import type { PickLeg } from "../types.js";
import type { SettledAngleRow } from "../angle-history-mapper.js";
import { playbookPlayFromLeg } from "./apply.js";
import type { PlaybookPlayId } from "./types.js";
import { weightedPriceBaselineRoi, priceBaselineRoiMap } from "../backtest-slice-baseline.js";
import type { PriceBucketRow } from "../backtest-placebo.js";
import { exactLinePreTipPrice } from "./exact-line-price.js";
import type { HistoryOddsQuote } from "../history-odds-quote.js";
import type { PlaybookPlayRow } from "./backtest-by-play.js";
import { REPORT_PLAYBOOK_IDS } from "./play-ids.js";
import { qualifiesPlaybookRungPrice, selectPlaybookRungs } from "./rung-selection.js";

export const PLAYBOOK_STAT_MARKETS = ["pts", "reb", "ast", "3pm"] as const;
export type PlaybookStatMarket = (typeof PLAYBOOK_STAT_MARKETS)[number];

export const PLAYBOOK_REPORT_PRICE_BANDS = [
  "$1.50–2.00",
  "$2.00–3.00",
  "$3.00–5.00",
  "$5.00+",
] as const;

export type PlaybookReportPriceBand = (typeof PLAYBOOK_REPORT_PRICE_BANDS)[number];

/** Report price bands for $1.50+ rungs only (exact-line pre-tip decimal). */
export function playbookReportPriceBand(price: number): PlaybookReportPriceBand | null {
  if (price < 1.5) return null;
  if (price < 2) return "$1.50–2.00";
  if (price < 3) return "$2.00–3.00";
  if (price < 5) return "$3.00–5.00";
  return "$5.00+";
}

export type PlaybookSliceRow = {
  play: PlaybookPlayId;
  slice: string;
  tagged: number;
  priced: number;
  unpriced: number;
  legs: number;
  hits: number;
  hitRate: number;
  avgP: number;
  impliedFromPrice: number;
  roi: number;
  baselineRoi: number;
  roiDeltaPp: number;
};

export type PlaybookSlateCoverageRow = {
  slateDate: string;
  situationsFound: number;
  legsTagged: number;
  legsPriced: number;
  legsScored: number;
  /** Tagged player-stat-situation groups with no pre-tip rung ≥ $1.50. */
  noQualifyingRungGroups: number;
};

export type PlaybookMetricAcc = {
  tagged: number;
  priced: number;
  unpriced: number;
  legs: number;
  hits: number;
  roi: number;
  pSum: number;
  impliedSum: number;
  mix: Record<string, number>;
};

function emptyAcc(): PlaybookMetricAcc {
  return {
    tagged: 0,
    priced: 0,
    unpriced: 0,
    legs: 0,
    hits: 0,
    roi: 0,
    pSum: 0,
    impliedSum: 0,
    mix: {},
  };
}

function mergeAcc(into: PlaybookMetricAcc, from: PlaybookMetricAcc): void {
  into.tagged += from.tagged;
  into.priced += from.priced;
  into.unpriced += from.unpriced;
  into.legs += from.legs;
  into.hits += from.hits;
  into.roi += from.roi;
  into.pSum += from.pSum;
  into.impliedSum += from.impliedSum;
  for (const [k, v] of Object.entries(from.mix)) {
    into.mix[k] = (into.mix[k] ?? 0) + v;
  }
}

function accToPlayRow(
  play: PlaybookPlayId,
  c: PlaybookMetricAcc,
  priceBase: Map<string, number>
): PlaybookPlayRow {
  const hitRate = c.legs ? c.hits / c.legs : 0;
  const roi = c.legs ? c.roi / c.legs : 0;
  const base = weightedPriceBaselineRoi(new Map(Object.entries(c.mix)), priceBase);
  return {
    play,
    legs: c.legs,
    tagged: c.tagged,
    priced: c.priced,
    unpriced: c.unpriced,
    hits: c.hits,
    hitRate,
    avgP: c.legs ? c.pSum / c.legs : 0,
    impliedFromPrice: c.legs ? c.impliedSum / c.legs : 0,
    roi,
    baselineRoi: base,
    roiDeltaPp: (roi - base) * 100,
  };
}

function accToSliceRow(
  play: PlaybookPlayId,
  slice: string,
  c: PlaybookMetricAcc,
  priceBase: Map<string, number>
): PlaybookSliceRow {
  const row = accToPlayRow(play, c, priceBase);
  return { ...row, slice };
}

function bumpTaggedCounts(
  pick: PickLeg,
  play: PlaybookPlayId,
  quote: { price: number } | null,
  targets: {
    byRule: Map<PlaybookPlayId, PlaybookMetricAcc>;
    byMarket: Map<string, PlaybookMetricAcc>;
    byBand: Map<string, PlaybookMetricAcc>;
  }
): void {
  const rule = targets.byRule.get(play) ?? emptyAcc();
  targets.byRule.set(play, rule);
  rule.tagged += 1;
  if (!quote) {
    rule.unpriced += 1;
  } else {
    rule.priced += 1;
  }

  if (PLAYBOOK_STAT_MARKETS.includes(pick.market as PlaybookStatMarket)) {
    const mk = `${play}|${pick.market}`;
    const m = targets.byMarket.get(mk) ?? emptyAcc();
    targets.byMarket.set(mk, m);
    m.tagged += 1;
    if (!quote) m.unpriced += 1;
    else m.priced += 1;
  }
}

function scoreTaggedLeg(
  pick: PickLeg,
  play: PlaybookPlayId,
  row: SettledAngleRow,
  quote: { price: number },
  targets: {
    byRule?: Map<PlaybookPlayId, PlaybookMetricAcc>;
    byMarket?: Map<string, PlaybookMetricAcc>;
    byBand?: Map<string, PlaybookMetricAcc>;
  }
): void {
  const profit = row.result === "hit" ? quote.price - 1 : -1;
  const band = playbookReportPriceBand(quote.price);
  if (!band) return;

  if (targets.byRule) {
    const rule = targets.byRule.get(play) ?? emptyAcc();
    targets.byRule.set(play, rule);
    rule.legs += 1;
    rule.pSum += row.modelP;
    rule.impliedSum += 1 / quote.price;
    rule.roi += profit;
    if (row.result === "hit") rule.hits += 1;
    rule.mix[band] = (rule.mix[band] ?? 0) + 1;
  }

  if (
    targets.byMarket &&
    PLAYBOOK_STAT_MARKETS.includes(pick.market as PlaybookStatMarket)
  ) {
    const mk = `${play}|${pick.market}`;
    const m = targets.byMarket.get(mk) ?? emptyAcc();
    targets.byMarket.set(mk, m);
    m.legs += 1;
    m.pSum += row.modelP;
    m.impliedSum += 1 / quote.price;
    m.roi += profit;
    if (row.result === "hit") m.hits += 1;
    m.mix[band] = (m.mix[band] ?? 0) + 1;
  }

  if (targets.byBand) {
    const bk = `${play}|${band}`;
    const b = targets.byBand.get(bk) ?? emptyAcc();
    targets.byBand.set(bk, b);
    b.tagged += 1;
    b.priced += 1;
    b.legs += 1;
    b.pSum += row.modelP;
    b.impliedSum += 1 / quote.price;
    b.roi += profit;
    if (row.result === "hit") b.hits += 1;
    b.mix[band] = (b.mix[band] ?? 0) + 1;
  }
}

export function accumulatePlaybookSlateMetrics(input: {
  picks: PickLeg[];
  rows: SettledAngleRow[];
  baselineBuckets: PriceBucketRow[];
  historyOdds?: Map<string, Record<string, HistoryOddsQuote>> | null;
}): {
  byRule: Map<PlaybookPlayId, PlaybookMetricAcc>;
  byMarket: Map<string, PlaybookMetricAcc>;
  byBand: Map<string, PlaybookMetricAcc>;
  legsTagged: number;
  legsPriced: number;
  legsScored: number;
  noQualifyingRungGroups: number;
} {
  const byRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
  const byMarket = new Map<string, PlaybookMetricAcc>();
  const byBand = new Map<string, PlaybookMetricAcc>();
  const rowById = new Map(input.rows.map((r) => [r.id, r]));
  let legsTagged = 0;
  let legsPriced = 0;
  let legsScored = 0;

  const rungs = selectPlaybookRungs({
    picks: input.picks,
    historyOdds: input.historyOdds,
  });

  for (const pick of input.picks) {
    const play = playbookPlayFromLeg(pick);
    if (!play || !REPORT_PLAYBOOK_IDS.includes(play)) continue;
    legsTagged += 1;
    const quote = exactLinePreTipPrice(pick, input.historyOdds);
    if (quote) legsPriced += 1;
    bumpTaggedCounts(pick, play, quote, { byRule, byMarket, byBand });

    if (!quote || !qualifiesPlaybookRungPrice(quote.price)) continue;
    const row = rowById.get(pick.id);
    if (!row || row.result === "other") continue;

    if (rungs.firstRungLegIds.has(pick.id)) {
      scoreTaggedLeg(pick, play, row, quote, { byRule, byMarket });
      legsScored += 1;
    }
    if (rungs.allQualifyingLegIds.has(pick.id)) {
      scoreTaggedLeg(pick, play, row, quote, { byBand });
    }
  }

  return {
    byRule,
    byMarket,
    byBand,
    legsTagged,
    legsPriced,
    legsScored,
    noQualifyingRungGroups: rungs.noQualifyingRungGroups,
  };
}

export function mergeAccMaps(
  into: Map<PlaybookPlayId, PlaybookMetricAcc>,
  from: Map<PlaybookPlayId, PlaybookMetricAcc>
): void {
  for (const [k, v] of from) {
    const cur = into.get(k) ?? emptyAcc();
    mergeAcc(cur, v);
    into.set(k, cur);
  }
}

export function mergeStringAccMaps(
  into: Map<string, PlaybookMetricAcc>,
  from: Map<string, PlaybookMetricAcc>
): void {
  for (const [k, v] of from) {
    const cur = into.get(k) ?? emptyAcc();
    mergeAcc(cur, v);
    into.set(k, cur);
  }
}

export function finalizeByRule(
  acc: Map<PlaybookPlayId, PlaybookMetricAcc>,
  baselineBuckets: PriceBucketRow[]
): PlaybookPlayRow[] {
  const priceBase = priceBaselineRoiMap(baselineBuckets);
  return REPORT_PLAYBOOK_IDS.map((play) =>
    accToPlayRow(play, acc.get(play) ?? emptyAcc(), priceBase)
  );
}

export function finalizeByMarket(
  acc: Map<string, PlaybookMetricAcc>,
  baselineBuckets: PriceBucketRow[]
): PlaybookSliceRow[] {
  const priceBase = priceBaselineRoiMap(baselineBuckets);
  const out: PlaybookSliceRow[] = [];
  for (const play of REPORT_PLAYBOOK_IDS) {
    for (const market of PLAYBOOK_STAT_MARKETS) {
      const c = acc.get(`${play}|${market}`) ?? emptyAcc();
      if (!c.tagged && !c.legs) continue;
      out.push(accToSliceRow(play, market, c, priceBase));
    }
  }
  return out;
}

export function finalizeByPriceBand(
  acc: Map<string, PlaybookMetricAcc>,
  baselineBuckets: PriceBucketRow[]
): PlaybookSliceRow[] {
  const priceBase = priceBaselineRoiMap(baselineBuckets);
  const out: PlaybookSliceRow[] = [];
  for (const play of REPORT_PLAYBOOK_IDS) {
    for (const band of PLAYBOOK_REPORT_PRICE_BANDS) {
      const c = acc.get(`${play}|${band}`) ?? emptyAcc();
      if (!c.tagged && !c.legs) continue;
      out.push(accToSliceRow(play, band, c, priceBase));
    }
  }
  return out;
}

export const PLAYBOOK_EARLY_LAST = "2026-11-09";
export const PLAYBOOK_LATE_FIRST = "2026-11-10";

export function playbookWindowHalves(slates: string[]): { early: string[]; late: string[] } {
  const early = slates.filter((d) => d <= PLAYBOOK_EARLY_LAST);
  const late = slates.filter((d) => d >= PLAYBOOK_LATE_FIRST);
  return { early, late };
}