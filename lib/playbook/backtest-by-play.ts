import type { PickLeg } from "../types.js";
import type { SettledAngleRow } from "../angle-history-mapper.js";
import { playbookPlayFromLeg } from "./apply.js";
import type { PlaybookPlayId } from "./types.js";
import { priceBucketLabel } from "../backtest-placebo.js";
import type { PriceBucketRow } from "../backtest-placebo.js";
import { weightedPriceBaselineRoi, priceBaselineRoiMap } from "../backtest-slice-baseline.js";
import { exactLinePreTipPrice } from "./exact-line-price.js";
import type { HistoryOddsQuote } from "../history-odds-quote.js";
import { REPORT_PLAYBOOK_IDS } from "./play-ids.js";

export type PlaybookPlayRow = {
  play: PlaybookPlayId;
  legs: number;
  tagged: number;
  priced: number;
  unpriced: number;
  hits: number;
  hitRate: number;
  avgP: number;
  impliedFromPrice: number;
  roi: number;
  baselineRoi: number;
  roiDeltaPp: number;
};

const PLAYS: PlaybookPlayId[] = [...REPORT_PLAYBOOK_IDS];

export function emptyPlaybookPlayRows(): PlaybookPlayRow[] {
  return PLAYS.map((play) => ({
    play,
    legs: 0,
    tagged: 0,
    priced: 0,
    unpriced: 0,
    hits: 0,
    hitRate: 0,
    avgP: 0,
    impliedFromPrice: 0,
    roi: 0,
    baselineRoi: 0,
    roiDeltaPp: 0,
  }));
}

export function accumulatePlaybookLegMetrics(input: {
  picks: PickLeg[];
  rows: SettledAngleRow[];
  baselineBuckets: PriceBucketRow[];
  historyOdds?: Map<string, Record<string, HistoryOddsQuote>> | null;
}): PlaybookPlayRow[] {
  const byPlay = new Map<
    PlaybookPlayId,
    {
      tagged: number;
      priced: number;
      unpriced: number;
      legs: number;
      hits: number;
      roi: number;
      pSum: number;
      impliedSum: number;
      mix: Record<string, number>;
    }
  >();
  for (const p of PLAYS) {
    byPlay.set(p, {
      tagged: 0,
      priced: 0,
      unpriced: 0,
      legs: 0,
      hits: 0,
      roi: 0,
      pSum: 0,
      impliedSum: 0,
      mix: {},
    });
  }
  const rowById = new Map(input.rows.map((r) => [r.id, r]));
  const priceBase = priceBaselineRoiMap(input.baselineBuckets);

  for (const pick of input.picks) {
    const play = playbookPlayFromLeg(pick) as PlaybookPlayId | null;
    if (!play || !byPlay.has(play)) continue;
    const acc = byPlay.get(play)!;
    acc.tagged += 1;
    const quote = exactLinePreTipPrice(pick, input.historyOdds);
    if (!quote) {
      acc.unpriced += 1;
      continue;
    }
    acc.priced += 1;
    const row = rowById.get(pick.id);
    if (!row || row.result === "other") continue;
    const profit = row.result === "hit" ? quote.price - 1 : -1;
    acc.legs += 1;
    acc.pSum += row.modelP;
    acc.impliedSum += 1 / quote.price;
    acc.roi += profit;
    if (row.result === "hit") acc.hits += 1;
    acc.mix[priceBucketLabel(quote.price)] = (acc.mix[priceBucketLabel(quote.price)] ?? 0) + 1;
  }

  return PLAYS.map((play) => {
    const c = byPlay.get(play)!;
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
  });
}