import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import {
  applyH2hBlendToModelP,
  computeH2hVsOpponent,
  h2hModelBlendWeight,
  h2hReasonLine,
  h2hReasonSupportive,
  H2H_BLEND_MAX,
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
  it("blend weight is zero below 3 effective meetings and caps at 5%", () => {
    expect(h2hModelBlendWeight(2)).toBe(0);
    expect(h2hModelBlendWeight(3)).toBeCloseTo(0.03);
    expect(h2hModelBlendWeight(10)).toBeCloseTo(H2H_BLEND_MAX);
    expect(H2H_BLEND_MAX).toBe(0.05);
  });

  it("always emits neutral reason at n≥2", () => {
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
    expect(text).toMatch(/^H2H: 0\/3 at this line vs BOS/);
    expect(h2hReasonSupportive(text!, { market: "reb", line: 8 } as PickLeg)).toBe(
      false
    );
  });

  it("blends model p only when effective n≥3", () => {
    const two = computeH2hVsOpponent({
      logs: rebLogs([10, 11]),
      defendingTeamId: "2",
      market: "reb",
      line: 8,
      asOf: new Date("2026-12-09T12:00:00.000Z"),
    });
    expect(applyH2hBlendToModelP(0.5, two)).toBe(0.5);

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
    expect(0.5 - blended).toBeLessThanOrEqual(0.05 + 1e-9);
  });

  it("formats reason line", () => {
    const line = h2hReasonLine({
      summary: {
        meetings: 3,
        hits: 0,
        statAvg: 6,
        minutesAvg: 28,
        effectiveMeetings: 3,
        weightedHits: 0,
        qualifyingSeasons: [2026],
        blendWeight: 0.03,
        lineupDiscountedGames: 0,
      },
      market: "reb",
      line: 8,
      opponentName: "Boston Celtics",
      asOf: new Date("2026-12-09T12:00:00.000Z"),
    });
    expect(line).toMatch(/H2H: 0\/3 at this line vs BOS/);
  });
});