import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import {
  armsSelectionFingerprintsDiffer,
  decideExperimentalCard,
  valueLegRoiSuspect,
  ODDS_COVERAGE_MIN,
} from "../lib/backtest-failclosed";
import {
  countOfficialCardBets,
  emptyValueLegAccumulator,
  finalizeValueLegAccumulator,
  officialCardSelectionFingerprint,
} from "../lib/backtest-scoring";
import {
  historicalAccessDenied,
  messageLooksHistoricalDenied,
} from "../lib/historical-access-denied";
import type { BacktestArmMetrics, BacktestHistoryFile } from "../lib/backtest-file";
import { BACKTEST_STATUS_FILE } from "../lib/backtest-file";
import { persistBacktestResults } from "../lib/backtest-history";
import { emptyBacktestBucketViews } from "../lib/backtest-scoring";
import type { MultiBet } from "../lib/types";

function arm(partial: Partial<BacktestArmMetrics> & Pick<BacktestArmMetrics, "label">): BacktestArmMetrics {
  return {
    valueLegRoi: 0.02,
    valueLegHitRate: 0.5,
    valueLegSample: 40,
    unpricedExcluded: 0,
    officialPnlUnits: 2,
    officialBets: 4,
    maeOverall: 4,
    maeBeneficiaries: 5,
    maxOfficialBetsOnSlate: 5,
    selectionByDate: {},
    buckets: emptyBacktestBucketViews(),
    ...partial,
  };
}

describe("decideExperimentalCard fail-closed", () => {
  const goodLive = arm({ label: "LIVE" });
  const goodExp = arm({
    label: "EXPERIMENTAL",
    valueLegRoi: 0.03,
    officialPnlUnits: 3,
    selectionByDate: { "2026-11-25": "mainPlay:a" },
  });
  const goodLiveDiff = arm({
    label: "LIVE",
    selectionByDate: { "2026-11-25": "mainPlay:b" },
  });

  it("rejects identical arms", () => {
    const r = decideExperimentalCard({
      live: goodLive,
      experimental: arm({ label: "EXPERIMENTAL", selectionByDate: goodLive.selectionByDate }),
      oddsCoveragePct: 0.9,
      armsDiffer: false,
      maxOfficialBetsPerSlate: 5,
      suspectLiveValueRoi: false,
      suspectExpValueRoi: false,
    });
    expect(r.experimentalCard).toBe(false);
    expect(r.reason).toMatch(/identical/i);
  });

  it("rejects low odds coverage", () => {
    const r = decideExperimentalCard({
      live: goodLiveDiff,
      experimental: goodExp,
      oddsCoveragePct: ODDS_COVERAGE_MIN - 0.05,
      armsDiffer: true,
      maxOfficialBetsPerSlate: 5,
      suspectLiveValueRoi: false,
      suspectExpValueRoi: false,
    });
    expect(r.experimentalCard).toBe(false);
    expect(r.reason).toMatch(/coverage/i);
  });

  it("rejects too many official bets per slate", () => {
    const r = decideExperimentalCard({
      live: goodLiveDiff,
      experimental: goodExp,
      oddsCoveragePct: 0.85,
      armsDiffer: true,
      maxOfficialBetsPerSlate: 13,
      suspectLiveValueRoi: false,
      suspectExpValueRoi: false,
    });
    expect(r.experimentalCard).toBe(false);
    expect(r.reason).toMatch(/Official bets/);
  });

  it("rejects suspect ROI", () => {
    const r = decideExperimentalCard({
      live: arm({ label: "LIVE", valueLegRoi: 0.45, selectionByDate: { d: "x" } }),
      experimental: arm({ label: "EXPERIMENTAL", selectionByDate: { d: "y" } }),
      oddsCoveragePct: 0.9,
      armsDiffer: true,
      maxOfficialBetsPerSlate: 5,
      suspectLiveValueRoi: true,
      suspectExpValueRoi: false,
    });
    expect(r.experimentalCard).toBe(false);
    expect(r.reason).toMatch(/Suspect/);
  });

  it("allows good case", () => {
    const r = decideExperimentalCard({
      live: goodLiveDiff,
      experimental: goodExp,
      oddsCoveragePct: 0.9,
      armsDiffer: true,
      maxOfficialBetsPerSlate: 5,
      suspectLiveValueRoi: false,
      suspectExpValueRoi: false,
    });
    expect(r.experimentalCard).toBe(true);
  });
});

describe("armsSelectionFingerprintsDiffer", () => {
  it("detects slate-level change", () => {
    expect(
      armsSelectionFingerprintsDiffer({ a: "1" }, { a: "2" })
    ).toBe(true);
    expect(
      armsSelectionFingerprintsDiffer({ a: "1" }, { a: "1", b: "1" })
    ).toBe(true);
    expect(
      armsSelectionFingerprintsDiffer({ a: "1" }, { a: "1" })
    ).toBe(false);
  });
});

describe("official card bet counting", () => {
  it("counts card multis only", () => {
    const multis: MultiBet[] = [
      { type: "mainPlay", legs: ["a"], label: "", combinedProbability: 0.5, combinedFairPrice: 2 },
      { type: "booster", legs: ["b"], label: "", combinedProbability: 0.1, combinedFairPrice: 10 },
    ];
    expect(countOfficialCardBets(multis)).toBe(1);
    expect(officialCardSelectionFingerprint(multis)).toContain("mainPlay:a");
  });
});

describe("value leg ROI excludes unpriced", () => {
  it("averages profit over priced stake only", () => {
    const acc = emptyValueLegAccumulator();
    acc.legs = 2;
    acc.stake = 2;
    acc.profit = 0.5;
    const fin = finalizeValueLegAccumulator(acc);
    expect(fin.roi).toBeCloseTo(0.25);
    acc.unpricedExcluded = 3;
    expect(finalizeValueLegAccumulator(acc).unpricedExcluded).toBe(3);
  });
});

describe("historical access denied", () => {
  it("detects 401/403", () => {
    expect(historicalAccessDenied({ status: 401, json: {} })).toBe(true);
    expect(historicalAccessDenied({ status: 403, json: {} })).toBe(true);
  });
  it("detects plan message", () => {
    expect(
      messageLooksHistoricalDenied(
        "Historical odds are not available on your usage plan. Please upgrade."
      )
    ).toBe(true);
    expect(historicalAccessDenied({ status: 200, json: { message: "historical not available" } })).toBe(
      true
    );
  });
});

describe("valueLegRoiSuspect", () => {
  it("flags extreme roi", () => {
    expect(valueLegRoiSuspect(0.31)).toBe(true);
    expect(valueLegRoiSuspect(-0.31)).toBe(true);
    expect(valueLegRoiSuspect(0.1)).toBe(false);
  });
});

describe("persistBacktestResults coverage guard", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bt-guard-"));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const stubReport = (): BacktestHistoryFile => ({
    from: "2026-11-12",
    to: "2026-11-14",
    writtenAt: new Date().toISOString(),
    slates: ["2026-11-12", "2026-11-13", "2026-11-14"],
    live: arm({ label: "LIVE" }),
    experimental: arm({
      label: "EXPERIMENTAL",
      selectionByDate: { "2026-11-12": "a" },
    }),
    decision: {
      experimentalCard: false,
      oddsCoveragePct: 0,
      armsDiffer: true,
      gamesCovered: 0,
      gamesTotal: 30,
    },
    combined: {},
  });

  it("writes status file instead of backtest result when historical coverage <70%", () => {
    const out = persistBacktestResults(tmp, stubReport());
    expect(out.insufficientHistoricalOdds).toBe(true);
    expect(out.reportPath).toBe("");
    const status = JSON.parse(
      fs.readFileSync(path.join(tmp, BACKTEST_STATUS_FILE), "utf8")
    ) as { status: string };
    expect(status.status).toMatch(/^insufficient historical odds: \d+ of \d+ games$/);
  });
});