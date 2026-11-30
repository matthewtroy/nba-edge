import type { BacktestArmMetrics } from "./backtest-file.js";
import type { BacktestBucketViews } from "./backtest-scoring.js";
import type { PriceBucketRow } from "./backtest-placebo.js";
import type { HistoryLeg, PickLeg } from "./types.js";
import type { SettledAngleRow } from "./angle-history-mapper.js";
import {
  classifyLegAngleFirst,
  buildAngleFirstContext,
} from "./angle-first-official.js";
import { freezeLegTier, type LegTier } from "./leg-tier.js";
import { priceBucketLabel } from "./backtest-placebo.js";

export type BucketCompareRow = {
  dimension: string;
  bucket: string;
  legs: number;
  hits: number;
  hitRate: number;
  modelRoi: number;
  baselineRoi: number;
  roiDeltaPp: number;
  avgModelP: number;
  calibrationGap: number;
};

function legRoi(hit: boolean, price: number): number {
  return hit ? price - 1 : -1;
}

function bump(
  acc: Map<string, { legs: number; hits: number; roi: number; pSum: number }>,
  key: string,
  hit: boolean,
  price: number,
  modelP: number
): void {
  const c = acc.get(key) ?? { legs: 0, hits: 0, roi: 0, pSum: 0 };
  c.legs += 1;
  if (hit) c.hits += 1;
  c.roi += legRoi(hit, price);
  c.pSum += modelP;
  acc.set(key, c);
}

function finalizeAcc(
  acc: Map<string, { legs: number; hits: number; roi: number; pSum: number }>,
  dimension: string,
  baseline: Map<string, number>
): BucketCompareRow[] {
  const rows: BucketCompareRow[] = [];
  for (const [bucket, c] of acc) {
    const modelRoi = c.legs ? c.roi / c.legs : 0;
    const baselineRoi = baseline.get(bucket) ?? modelRoi;
    const hitRate = c.legs ? c.hits / c.legs : 0;
    const avgModelP = c.legs ? c.pSum / c.legs : 0;
    rows.push({
      dimension,
      bucket,
      legs: c.legs,
      hits: c.hits,
      hitRate,
      modelRoi,
      baselineRoi,
      roiDeltaPp: (modelRoi - baselineRoi) * 100,
      avgModelP,
      calibrationGap: hitRate - avgModelP,
    });
  }
  return rows.sort((a, b) => a.bucket.localeCompare(b.bucket));
}

function pCalibrationBin(p: number): string {
  if (p < 0.2) return "0.00–0.19";
  if (p < 0.35) return "0.20–0.34";
  if (p < 0.5) return "0.35–0.49";
  if (p < 0.65) return "0.50–0.64";
  if (p < 0.8) return "0.65–0.79";
  return "0.80–0.95";
}

function baselineMapFromPriceRows(rows: PriceBucketRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.bucket, r.roi);
  return m;
}

export function buildBucketCompareTables(input: {
  picks: PickLeg[];
  rows: SettledAngleRow[];
  baselinePriceBuckets: PriceBucketRow[];
  injuries?: import("./types.js").InjuryEntry[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
  armLabel: "LIVE" | "EXPERIMENTAL";
}): BucketCompareRow[] {
  const ctx = buildAngleFirstContext({
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  });
  const pickById = new Map(input.picks.map((p) => [p.id, p]));
  const priceBaseline = baselineMapFromPriceRows(input.baselinePriceBuckets);

  const price = new Map<string, { legs: number; hits: number; roi: number; pSum: number }>();
  const market = new Map<string, { legs: number; hits: number; roi: number; pSum: number }>();
  const tier = new Map<string, { legs: number; hits: number; roi: number; pSum: number }>();
  const angle = new Map<string, { legs: number; hits: number; roi: number; pSum: number }>();
  const tag = new Map<string, { legs: number; hits: number; roi: number; pSum: number }>();
  const cal = new Map<string, { legs: number; hits: number; roi: number; pSum: number }>();

  for (const row of input.rows) {
    if (row.result === "other" || !row.matchedPick) continue;
    const pick = pickById.get(row.id);
    if (!pick?.bestPrice || pick.bestPrice <= 1) continue;
    const hit = row.result === "hit";
    const cls = classifyLegAngleFirst(pick, ctx);
    const angleKey =
      cls.angles.some((a) => a.kind === "ABSENCE")
        ? "ABSENCE"
        : cls.angles.some((a) => a.kind === "ROLE")
          ? "ROLE"
          : "PRICE_ONLY";
    const tierKey: LegTier = freezeLegTier(pick, pick.bestBookie ?? "");
    const tagKey =
      pick.tags.find((t) => t !== "admin") ??
      (pick.tags[0] ?? "untagged");
    bump(price, priceBucketLabel(pick.bestPrice), hit, pick.bestPrice, row.modelP);
    bump(market, pick.market, hit, pick.bestPrice, row.modelP);
    bump(tier, tierKey, hit, pick.bestPrice, row.modelP);
    bump(angle, `${input.armLabel}/${angleKey}`, hit, pick.bestPrice, row.modelP);
    bump(tag, tagKey, hit, pick.bestPrice, row.modelP);
    bump(cal, pCalibrationBin(row.modelP), hit, pick.bestPrice, row.modelP);
  }

  return [
    ...finalizeAcc(price, "price", priceBaseline),
    ...finalizeAcc(market, "market", new Map()),
    ...finalizeAcc(tier, "tier", new Map()),
    ...finalizeAcc(angle, "angle", new Map()),
    ...finalizeAcc(tag, "tag", new Map()),
    ...finalizeAcc(cal, "calibration", new Map()),
  ];
}

export function highlightBeatsBaseline(rows: BucketCompareRow[]): BucketCompareRow[] {
  return rows.filter((r) => r.legs >= 100 && r.roiDeltaPp >= 5);
}

export function armSummaryLine(m: BacktestArmMetrics): string {
  const b = m.buckets;
  return [
    `official ${m.officialBets} bets ${m.officialPnlUnits >= 0 ? "+" : ""}${m.officialPnlUnits.toFixed(2)}u`,
    `value ${m.valueLegSample} legs ROI ${(m.valueLegRoi * 100).toFixed(1)}%`,
    `hit ${(m.valueLegHitRate * 100).toFixed(1)}%`,
    `unpriced excl ${m.unpricedExcluded}`,
    `all picks ${b.allPicks.legs}`,
  ].join(" · ");
}

export function bucketsToMarkdown(
  title: string,
  views: BacktestBucketViews
): string[] {
  const lines = [`### ${title}`, "", "| slice | legs | hit% | ROI | avg p |", "| --- | ---: | ---: | ---: | ---: |"];
  const push = (name: string, t: typeof views.officialCard) => {
    lines.push(
      `| ${name} | ${t.legs} | ${(t.hitRate * 100).toFixed(1)}% | ${(t.legs ? (t.roi / t.legs) * 100 : 0).toFixed(1)}% | ${(t.avgModelP * 100).toFixed(1)}% |`
    );
  };
  push("official card", views.officialCard);
  push("value EV≥8%", views.valueEv8);
  push("all priced", views.allPriced);
  for (const [k, v] of Object.entries(views.byTier)) {
    if (v.legs) push(`tier ${k}`, v);
  }
  for (const [k, v] of Object.entries(views.byAngle)) {
    if (v.legs) push(`angle ${k}`, v);
  }
  lines.push("");
  return lines;
}