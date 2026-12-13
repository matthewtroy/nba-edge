import type { Market, PickLeg } from "./types.js";
import { coalescePts } from "./types.js";
import { buildCatalogMarketIndex } from "./catalog-index.js";
import { siblingRungs } from "./leg-rungs.js";
import { mainLineRungIndex } from "./playbook/near-line-card-rung-limits.js";

/** Standard milestone rungs (keep in sync with `lib/pricing.ts` RUNGS). */
export const PRICING_RUNGS: Record<string, number[]> = {
  pts: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
  reb: [3, 5, 7, 10, 13, 15],
  ast: [3, 5, 7, 10, 13],
  "3pm": [1, 2, 3, 4, 5],
  q1pts: [3, 5, 7, 10],
  q1reb: [1, 3, 5],
  q1ast: [1, 3, 5],
};

export type RungBucket = "<=0" | "+1" | "+2" | "+3+";

export function rungLadderForMarket(market: Market): number[] | null {
  if (market === "dd" || market === "td") return null;
  return PRICING_RUNGS[market] ?? null;
}

function seasonAnchorForMarket(leg: PickLeg): number | null {
  const sa = leg.seasonAvg;
  if (!sa) return null;
  switch (leg.market) {
    case "pts":
    case "q1pts":
      return sa.pts;
    case "reb":
    case "q1reb":
      return sa.reb;
    case "ast":
    case "q1ast":
      return sa.ast;
    case "3pm":
      return sa.threes;
    default:
      return null;
  }
}

function rungIndexAtOrBelow(ladder: number[], value: number): number {
  let idx = 0;
  for (let i = 0; i < ladder.length; i++) {
    if (ladder[i]! <= value + 1e-9) idx = i;
    else break;
  }
  return idx;
}

/** Steps from season-anchored rung to the priced line (same player-market ladder). */
export function rungBucketForLeg(leg: PickLeg): RungBucket {
  const ladder = rungLadderForMarket(leg.market);
  if (!ladder?.length || leg.line == null) return "<=0";
  const anchorStat = seasonAnchorForMarket(leg);
  const anchor =
    anchorStat != null
      ? rungIndexAtOrBelow(ladder, anchorStat)
      : rungIndexAtOrBelow(ladder, ladder[0]!);
  const lineIdx = rungIndexAtOrBelow(ladder, leg.line);
  const dist = lineIdx - anchor;
  if (dist <= 0) return "<=0";
  if (dist === 1) return "+1";
  if (dist === 2) return "+2";
  return "+3+";
}

function rungBucketFromDistance(dist: number): RungBucket {
  if (dist <= 0) return "<=0";
  if (dist === 1) return "+1";
  if (dist === 2) return "+2";
  return "+3+";
}

/** Rung bucket from main catalog line nearest ~$1.90 (falls back to season anchor). */
export function rungBucketForLegMainLine(leg: PickLeg, catalog: PickLeg[]): RungBucket {
  const rungs = siblingRungs(catalog, leg);
  if (rungs.length < 2) return rungBucketForLeg(leg);
  const index = buildCatalogMarketIndex(catalog);
  const bookie =
    leg.bestBookie ?? Object.keys(leg.bookiePrices ?? {}).find((b) => leg.bookiePrices![b]! > 1);
  if (!bookie) return rungBucketForLeg(leg);
  const mainIdx = mainLineRungIndex(rungs, bookie, catalog, index);
  if (mainIdx == null) return rungBucketForLeg(leg);
  const legIdx = rungs.findIndex((r) => r.id === leg.id);
  if (legIdx < 0) return rungBucketForLeg(leg);
  return rungBucketFromDistance(legIdx - mainIdx);
}

export function statAtLineFromLogs(
  market: Market,
  line: number,
  logs: { pts: number | null; reb: number; ast: number; threes: number; q1Pts?: number | null; q1Reb?: number | null; q1Ast?: number | null }[]
): number | null {
  if (!logs.length) return null;
  const vals = logs.map((g) => {
    switch (market) {
      case "pts":
        return coalescePts(g.pts);
      case "reb":
        return g.reb;
      case "ast":
        return g.ast;
      case "3pm":
        return g.threes;
      case "q1pts":
        return g.q1Pts ?? 0;
      case "q1reb":
        return g.q1Reb ?? 0;
      case "q1ast":
        return g.q1Ast ?? 0;
      default:
        return null;
    }
  });
  const nums = vals.filter((v): v is number => v != null && Number.isFinite(v));
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}