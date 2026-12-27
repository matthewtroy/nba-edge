import { describe, expect, it } from "vitest";
import type { SettledLegRecord } from "../lib/settled-leg-record";
import {
  evaluateSettledCalibrationHoldout,
  settledLegEvalGroup,
} from "../lib/settled-leg-calibration-holdout";

function leg(
  over: Partial<SettledLegRecord> & { slateDate: string }
): SettledLegRecord {
  return {
    legId: over.legId ?? "l1",
    playerId: "p1",
    playerName: "A",
    gameId: "g1",
    market: "pts",
    line: 20,
    probability: 0.5,
    modelProbability: over.modelProbability ?? 0.5,
    rungBucket: "<=0",
    angle: "plain",
    result: "hit",
    actualValue: 22,
    recordedAt: "2026-12-01T00:00:00Z",
    ...over,
  };
}

describe("settled-leg calibration holdout", () => {
  it("maps Matthew evaluation groups", () => {
    expect(
      settledLegEvalGroup(
        leg({ market: "pts", angle: "angle", slateDate: "2026-12-01" })
      )
    ).toBe("pts_angle");
    expect(
      settledLegEvalGroup(
        leg({ market: "reb", rungBucket: "<=0", angle: "plain", slateDate: "2026-12-01" })
      )
    ).toBe("reb_near_line");
    expect(
      settledLegEvalGroup(
        leg({ rungBucket: "+3+", slateDate: "2026-12-01" })
      )
    ).toBe("rung_2plus");
  });

  it("fits on pre-holdout slates only and reports holdout rows", () => {
    const pool: SettledLegRecord[] = [];
    for (let i = 0; i < 6500; i++) {
      const fitDay = String(1 + (i % 12)).padStart(2, "0");
      const holdDay = String(15 + (i % 8)).padStart(2, "0");
      const d = i < 5200 ? `2026-12-${fitDay}` : `2026-12-${holdDay}`;
      pool.push(
        leg({
          legId: `l${i}`,
          slateDate: d,
          market: i % 3 === 0 ? "pts" : "reb",
          angle: i % 5 === 0 ? "angle" : "plain",
          rungBucket: i % 7 === 0 ? "+2" : "<=0",
          modelProbability: 0.45,
          result: i % 10 < 4 ? "hit" : "miss",
        })
      );
    }
    const { rows, fitFile } = evaluateSettledCalibrationHoldout(pool);
    expect(fitFile.cells.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.split === "holdout" && r.group === "pts_angle")).toBe(
      true
    );
  });
});