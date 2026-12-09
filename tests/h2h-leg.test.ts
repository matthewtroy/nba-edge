import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import {
  applyH2hBlendToModelP,
  computeH2hVsOpponent,
  h2hBlocksMainPlayDoubleUp,
  h2hModelBlendWeight,
  h2hReasonLine,
  h2hReasonSupportive,
  H2H_CAUTION_TAG,
} from "../lib/h2h-leg";
import { h2hReasonPhrase } from "../lib/h2h-reason";

function rebLogs(reb: number[], oppId = "2"): PlayerGameLog[] {
  return reb.map((r, i) => ({
    gameId: `g${i}`,
    date: `2025-11-${String(10 - i).padStart(2, "0")}`,
    minutes: 30,
    pts: 12,
    reb: r,
    ast: 4,
    threes: 1,
    opponentTeamId: oppId,
  }));
}

describe("h2h leg", () => {
  it("blend weight is zero below 2 meetings and caps at 15%", () => {
    expect(h2hModelBlendWeight(1)).toBe(0);
    expect(h2hModelBlendWeight(2)).toBeCloseTo(0.08);
    expect(h2hModelBlendWeight(10)).toBeCloseTo(0.15);
  });

  it("always emits reason at n≥2", () => {
    const logs = rebLogs([6, 5, 7]);
    const text = h2hReasonPhrase({
      logs,
      playerId: "p1",
      defendingTeamId: "2",
      market: "reb",
      line: 8,
      opponentName: "Boston Celtics",
      slateDate: "2026-12-09",
    });
    expect(text).toBe("vs Celtics: 0/3 at 8+ reb (avg 6.0)");
    expect(h2hReasonSupportive(text!, { market: "reb", line: 8 } as PickLeg)).toBe(
      false
    );
  });

  it("blends model p toward h2h hit rate", () => {
    const summary = computeH2hVsOpponent({
      logs: rebLogs([10, 11, 9]),
      defendingTeamId: "2",
      market: "reb",
      line: 8,
      asOf: new Date("2026-12-09T12:00:00.000Z"),
    });
    expect(summary?.hits).toBe(3);
    const blended = applyH2hBlendToModelP(0.5, summary);
    expect(blended).toBeGreaterThan(0.5);
  });

  it("blocks main play at 0 hits when n≥3 without role exemption", () => {
    const summary = computeH2hVsOpponent({
      logs: rebLogs([6, 5, 4]),
      defendingTeamId: "2",
      market: "reb",
      line: 8,
      asOf: new Date("2026-12-09T12:00:00.000Z"),
    });
    const leg = {
      market: "reb",
      line: 8,
      reasons: [],
      tags: [],
    } as PickLeg;
    expect(h2hBlocksMainPlayDoubleUp(leg, summary)).toBe(true);
    leg.tags = ["playbook:R1"];
    expect(h2hBlocksMainPlayDoubleUp(leg, summary)).toBe(false);
  });

  it("formats reason line", () => {
    const line = h2hReasonLine({
      summary: { meetings: 3, hits: 0, statAvg: 6, minutesAvg: 28 },
      market: "reb",
      line: 8,
      opponentName: "Boston Celtics",
    });
    expect(line).toMatch(/vs Celtics: 0\/3 at 8\+ reb/);
    expect(H2H_CAUTION_TAG).toBe("H2H caution");
  });
});