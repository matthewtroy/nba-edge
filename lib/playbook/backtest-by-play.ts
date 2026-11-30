import type { PickLeg } from "../types.js";
import type { SettledAngleRow } from "../angle-history-mapper.js";
import { playbookPlayFromLeg } from "./apply.js";
import type { PlaybookPlayId } from "./types.js";
import { priceBucketLabel } from "../backtest-placebo.js";
import type { PriceBucketRow } from "../backtest-placebo.js";
import { weightedPriceBaselineRoi, priceBaselineRoiMap } from "../backtest-slice-baseline.js";

export type PlaybookPlayRow = {
  play: PlaybookPlayId;
  legs: number;
  hits: number;
  hitRate: number;
  avgP: number;
  roi: number;
  baselineRoi: number;
  roiDeltaPp: number;
};

const PLAYS: PlaybookPlayId[] = ["P1", "P2", "P3", "P4", "P5", "P6", "P7"];

export function emptyPlaybookPlayRows(): PlaybookPlayRow[] {
  return PLAYS.map((play) => ({
    play,
    legs: 0,
    hits: 0,
    hitRate: 0,
    avgP: 0,
    roi: 0,
    baselineRoi: 0,
    roiDeltaPp: 0,
  }));
}

export function accumulatePlaybookLegMetrics(input: {
  picks: PickLeg[];
  rows: SettledAngleRow[];
  baselineBuckets: PriceBucketRow[];
}): PlaybookPlayRow[] {
  const byPlay = new Map<PlaybookPlayId, { legs: number; hits: number; roi: number; pSum: number; mix: Record<string, number> }>();
  for (const p of PLAYS) {
    byPlay.set(p, { legs: 0, hits: 0, roi: 0, pSum: 0, mix: {} });
  }
  const pickById = new Map(input.picks.map((p) => [p.id, p]));
  const priceBase = priceBaselineRoiMap(input.baselineBuckets);
  for (const row of input.rows) {
    if (row.result === "other" || !row.matchedPick) continue;
    const pick = pickById.get(row.id);
    if (!pick?.bestPrice || pick.bestPrice <= 1) continue;
    const play = playbookPlayFromLeg(pick) as PlaybookPlayId | null;
    if (!play || !byPlay.has(play)) continue;
    const acc = byPlay.get(play)!;
    acc.legs += 1;
    acc.pSum += row.modelP;
    acc.roi += row.profitUnits;
    if (row.result === "hit") acc.hits += 1;
    const b = priceBucketLabel(pick.bestPrice);
    acc.mix[b] = (acc.mix[b] ?? 0) + 1;
  }
  return PLAYS.map((play) => {
    const c = byPlay.get(play)!;
    const hitRate = c.legs ? c.hits / c.legs : 0;
    const roi = c.legs ? c.roi / c.legs : 0;
    const base = weightedPriceBaselineRoi(new Map(Object.entries(c.mix)), priceBase);
    return {
      play,
      legs: c.legs,
      hits: c.hits,
      hitRate,
      avgP: c.legs ? c.pSum / c.legs : 0,
      roi,
      baselineRoi: base,
      roiDeltaPp: (roi - base) * 100,
    };
  });
}