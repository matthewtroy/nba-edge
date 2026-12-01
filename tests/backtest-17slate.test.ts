import { afterEach, describe, expect, it } from "vitest";
import {
  backtest17SlateDates,
  BACKTEST_17_FROM,
  BACKTEST_17_TO,
} from "../lib/backtest-slate-range";
import { resolveBackfillRange } from "../lib/backfill-history-range";
import { historyOddsExists } from "../lib/history-odds-map";
import { fitAnchorWeights } from "../lib/backtest-market-anchor";
import { priceBucketLabel } from "../lib/backtest-placebo";
import { highlightBeatsBaseline, type BucketCompareRow } from "../lib/backtest-bucket-doc";
import path from "path";
import fs from "fs";

const root = path.resolve(import.meta.dirname, "..");
const dataRoot = process.env.BACKTEST_DATA_ROOT ?? path.join(root, "public/data");

describe("backtest 17-slate analysis", () => {
  afterEach(async () => {
    const { clearBacktestArmOverrides } = await import("../lib/backtest-arm-overrides");
    clearBacktestArmOverrides();
  });
  it("lists full-window slates with history odds Oct 21–Nov 29", () => {
    if (!fs.existsSync(dataRoot)) return;
    const range = resolveBackfillRange({ from: BACKTEST_17_FROM, to: BACKTEST_17_TO });
    if ("error" in range) throw new Error(range.error);
    const dates = backtest17SlateDates(dataRoot);
    for (const d of dates) {
      expect(range.dates).toContain(d);
      expect(historyOddsExists(dataRoot, d)).toBe(true);
    }
    if (fs.existsSync(path.join(dataRoot, "history/2026-10-21/odds.json"))) {
      expect(dates).toContain("2026-10-21");
      expect(dates.length).toBeGreaterThanOrEqual(17);
    }
  });

  it("walk-forward fits anchor weights per price bucket", () => {
    const weights = fitAnchorWeights([
      {
        bucket: priceBucketLabel(2.1),
        hit: true,
        profit: 1.1,
        modelP: 0.55,
        marketP: 0.48,
        price: 2.1,
      },
      {
        bucket: priceBucketLabel(2.1),
        hit: false,
        profit: -1,
        modelP: 0.52,
        marketP: 0.48,
        price: 2.1,
      },
    ]);
    expect(weights[priceBucketLabel(2.1)]).toBeGreaterThanOrEqual(0);
    expect(weights[priceBucketLabel(2.1)]).toBeLessThanOrEqual(1);
  });

  it("bucket highlight maths: ≥5pp with n≥100", () => {
    const rows: BucketCompareRow[] = [
      {
        dimension: "price",
        bucket: "2.00–2.99",
        legs: 120,
        hits: 50,
        hitRate: 0.42,
        modelRoi: 0.02,
        baselineRoi: -0.04,
        roiDeltaPp: 6,
        avgModelP: 0.45,
        calibrationGap: -0.03,
      },
      {
        dimension: "price",
        bucket: "3.00–4.99",
        legs: 50,
        hits: 20,
        hitRate: 0.4,
        modelRoi: 0.1,
        baselineRoi: 0,
        roiDeltaPp: 10,
        avgModelP: 0.4,
        calibrationGap: 0,
      },
    ];
    expect(highlightBeatsBaseline(rows)).toHaveLength(1);
  });

  it("offline slate runs for history date with bootstrap", async () => {
    if (!fs.existsSync(path.join(dataRoot, "history/2026-11-25/odds.json"))) {
      return;
    }
    const { runOfflineSlate } = await import("../lib/model-calibration-offline");
    const { loadGameLogCache } = await import("../lib/game-log-cache");
    const { expProbabilityDiffCount } = await import("../lib/backtest-market-anchor");
    const { applyBacktestLiveArm, applyBacktestExperimentalArm, clearBacktestArmOverrides } =
      await import("../lib/backtest-arm-overrides");
    const cache = loadGameLogCache(dataRoot);
    const { picks } = runOfflineSlate("2026-11-25", cache, { dataRoot });
    expect(picks.length).toBeGreaterThan(50);
    applyBacktestLiveArm();
    const live = runOfflineSlate("2026-11-25", cache, { dataRoot });
    applyBacktestExperimentalArm();
    const exp = runOfflineSlate("2026-11-25", cache, { dataRoot });
    clearBacktestArmOverrides();
    const liveMap = new Map(live.picks.map((p) => [p.id, p.probability]));
    let diff = 0;
    for (const p of exp.picks) {
      const lv = liveMap.get(p.id);
      if (lv != null && Math.abs(lv - p.probability) >= 0.003) diff += 1;
    }
    expect(diff).toBeGreaterThan(0);
    const { differingLegs } = expProbabilityDiffCount({
      dates: ["2026-11-25"],
      dataRoot,
      cache,
    });
    expect(differingLegs).toBeGreaterThan(0);
  });
});