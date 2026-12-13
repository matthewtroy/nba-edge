import { describe, expect, it } from "vitest";
import type { SettledLegRecord } from "../lib/settled-leg-record";
import {
  SETTLED_CALIBRATION_CAP_PP,
  SETTLED_CALIBRATION_MIN_LEGS,
  SETTLED_CELL_MIN_N,
  applySettledLegCellCalibration,
  calibrationDeltaPp,
  fitSettledLegCalibration,
  type SettledLegCellFit,
} from "../lib/settled-leg-calibration";
import { rungBucketForLeg } from "../lib/rung-bucket";
import type { PickLeg } from "../lib/types";

function synthLeg(
  i: number,
  p: number,
  hit: boolean,
  overrides?: Partial<SettledLegRecord>
): SettledLegRecord {
  return {
    slateDate: "2026-11-28",
    legId: `leg-${i}`,
    playerId: "p1",
    playerName: "Player",
    gameId: "g1",
    market: "reb",
    line: 7,
    probability: p,
    modelProbability: p,
    rungBucket: "+1",
    angle: "plain",
    result: hit ? "hit" : "miss",
    actualValue: hit ? 8 : 2,
    recordedAt: "2026-11-29T00:00:00.000Z",
    ...overrides,
  };
}

describe("settled-leg calibration", () => {
  it("fits synthetic overrated cell and shrinks high model p", () => {
    const dates = [
      "2026-11-25",
      "2026-11-26",
      "2026-11-28",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ];
    const legs: SettledLegRecord[] = [];
    for (let i = 0; i < SETTLED_CELL_MIN_N + 20; i++) {
      legs.push(
        synthLeg(i, 0.82, i % 5 === 0, { slateDate: dates[i % dates.length]! })
      );
    }
    for (let i = 0; i < SETTLED_CALIBRATION_MIN_LEGS; i++) {
      legs.push(
        synthLeg(5000 + i, 0.55, i % 3 === 0, {
          slateDate: dates[i % dates.length]!,
          rungBucket: "<=0",
        })
      );
    }
    const cal = fitSettledLegCalibration(legs);
    const cell = cal.cells.find(
      (c) => c.market === "reb" && c.rungBucket === "+1" && c.angle === "plain"
    );
    expect(cell).toBeTruthy();
    expect(cell!.n).toBeGreaterThanOrEqual(SETTLED_CELL_MIN_N);
    const adjusted = applySettledLegCellCalibration(0.82, "reb", "+1", "plain", cal);
    expect(adjusted).toBeLessThan(0.82);
  });

  it("noop fit when pool below global leg/slate gates", () => {
    const legs: SettledLegRecord[] = [];
    for (let i = 0; i < 100; i++) {
      legs.push(synthLeg(i, 0.7, i % 2 === 0, { slateDate: "2026-11-28" }));
    }
    const cal = fitSettledLegCalibration(legs);
    expect(cal.disabledReason).toMatch(/noop/);
    expect(cal.cells).toHaveLength(0);
    expect(applySettledLegCellCalibration(0.7, "reb", "+1", "plain", cal)).toBe(0.7);
    expect(cal.legCount).toBeLessThan(SETTLED_CALIBRATION_MIN_LEGS);
  });

  it("falls back to parent when cell n < 150", () => {
    const legs: SettledLegRecord[] = [];
    for (let i = 0; i < 40; i++) {
      legs.push(synthLeg(i, 0.7, i % 3 === 0, { rungBucket: "+3+", angle: "angle" }));
    }
    const dates = [
      "2026-11-25",
      "2026-11-26",
      "2026-11-28",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ];
    for (let i = 0; i < SETTLED_CELL_MIN_N + 10; i++) {
      legs.push(
        synthLeg(100 + i, 0.68, i % 4 === 0, {
          rungBucket: "<=0",
          angle: "plain",
          slateDate: dates[i % dates.length]!,
        })
      );
    }
    for (let i = 0; i < SETTLED_CALIBRATION_MIN_LEGS; i++) {
      legs.push(
        synthLeg(1000 + i, 0.55, i % 3 === 0, {
          rungBucket: "<=0",
          angle: "plain",
          slateDate: dates[i % dates.length]!,
        })
      );
    }
    const cal = fitSettledLegCalibration(legs);
    const sparse = cal.cells.find(
      (c) => c.market === "reb" && c.rungBucket === "+3+" && c.angle === "angle"
    );
    expect(sparse).toBeTruthy();
    expect(sparse!.source).toBe("parent");
    expect(sparse!.n).toBeLessThan(SETTLED_CELL_MIN_N);
  });

  it("caps per-leg adjustment at +/-12pp", () => {
    const fit: SettledLegCellFit = {
      market: "pts",
      rungBucket: "<=0",
      angle: "plain",
      n: 200,
      intercept: 2,
      slope: 0.4,
      shrink: 0.95,
      avgPredicted: 0.8,
      avgActual: 0.4,
      gapPp: -40,
      source: "cell",
    };
    const delta = calibrationDeltaPp(fit, 0.85);
    expect(Math.abs(delta)).toBeLessThanOrEqual(SETTLED_CALIBRATION_CAP_PP + 1e-6);
  });

  it("rung bucket steps from season anchor", () => {
    const leg = {
      market: "pts",
      line: 25,
      seasonAvg: { pts: 18, reb: 5, ast: 4, threes: 2 },
      tags: [],
      reasons: [],
    } as PickLeg;
    expect(rungBucketForLeg(leg)).toBe("+2");
  });
});