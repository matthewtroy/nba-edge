import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { rebBlendedModelP, ptsFormCorrectedModelP } from "../lib/reb-probability-blend";
import { hitRateAtLineLast10 } from "../lib/leg-history";
import { mainPlayPreferenceTier } from "../lib/main-play-preference";
import type { PickLeg } from "../lib/types";
import { vi } from "vitest";
import * as angleLift from "../lib/main-play-angle-lift";

function logsFromReb(series: number[]): PlayerGameLog[] {
  return series.map((reb, i) => ({
    gameId: `g${i}`,
    date: `2026-11-${String(10 + i).padStart(2, "0")}`,
    minutes: 30,
    pts: 10,
    reb,
    ast: 3,
    threes: 1,
    source: "espn",
  }));
}

describe("reb calibration blend", () => {
  it("pulls reb model toward last-10 hit rate when distribution is low", () => {
    const logs = logsFromReb([9, 8, 10, 11, 9, 8, 10, 9, 11, 10]);
    const hr = hitRateAtLineLast10(logs, "reb", 7);
    expect(hr).not.toBeNull();
    expect(hr!).toBeGreaterThan(0.85);
    const blended = rebBlendedModelP({
      distributionP: 0.51,
      logs,
      line: 7,
      projectedMinutes: 32,
    });
    expect(blended).toBeGreaterThan(0.65);
  });

  it("pulls hot pts model toward last-10", () => {
    const logs = logsFromReb([8, 6, 5, 4, 12, 3, 5, 4, 6, 5].map((reb, i) => reb));
    const ptsLogs: PlayerGameLog[] = logs.map((g, i) => ({
      ...g,
      pts: [8, 6, 5, 4, 12, 3, 5, 4, 6, 5][i]!,
    }));
    const out = ptsFormCorrectedModelP({
      distributionP: 0.77,
      logs: ptsLogs,
      line: 10,
    });
    expect(out).toBeLessThan(0.77);
    expect(out).toBeGreaterThan(0.35);
  });
});

describe("main play preference", () => {
  const base: PickLeg = {
    id: "x",
    gameId: "g",
    team: "A",
    opponent: "B",
    playerId: "p",
    playerName: "Test",
    headshotUrl: "",
    market: "reb",
    line: 7,
    probability: 0.62,
    fairPrice: 1.5,
    takeAt: 1.65,
    bestPrice: 1.7,
    tags: ["Playbook: R1"],
    reasons: [{ type: "injury", text: "Out → reb: 8.2 without (n=6, shrunk 3.1 vs 6.1 season)" }],
    recentTenVsLine: Array(10).fill("hit"),
    starter: true,
    starterEligible: true,
    projectedMinutes: 32,
    seasonAvg: { pts: 10, reb: 8, ast: 2, threes: 1 },
    withoutSampleGames: 6,
  };

  it("ranks rebound angle on starters above points role legs", () => {
    vi.spyOn(angleLift, "isQualifyingMainPlayAngleLeg").mockImplementation(
      (leg) => leg.market === "reb"
    );
    const reb = { ...base, market: "reb" as const };
    const pts: PickLeg = {
      ...base,
      id: "y",
      market: "pts",
      line: 15,
      projectedMinutes: 18,
      starter: false,
      starterEligible: false,
      tags: ["Value"],
      reasons: [{ type: "form", text: "6/10 at this line" }],
    };
    expect(mainPlayPreferenceTier(reb)).toBeGreaterThan(mainPlayPreferenceTier(pts));
    vi.restoreAllMocks();
  });
});