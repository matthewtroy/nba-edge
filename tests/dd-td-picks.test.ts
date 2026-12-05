import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import { buildLegsForPlayer } from "../lib/pricing";
import { filterPicksWithSupportiveReasons } from "../lib/picks-supportive-filter";
import { probDoubleDouble, probDoubleDoubleIndependent } from "../lib/distributions";
import {
  attachDoubleDoubleAngleTag,
  DD_ANGLE_TAG,
  milestoneDualLiftOk,
} from "../lib/dd-td-angle";
import { computeVolumeLifts } from "../lib/absence-angle-engine";
import { gradeLegFromBox } from "../lib/grading";
import { legOddsLookupKey } from "../lib/odds";

const row = (
  over: Partial<PlayerGameLog> & { minutes: number; pts: number; reb: number; ast: number }
): PlayerGameLog => ({
  date: "2026-12-01",
  gameId: over.gameId ?? "g",
  opponent: "X",
  threes: 1,
  ...over,
});

describe("dd/td picks", () => {
  it("priced dd in oddsMap becomes a leg", () => {
    const key = legOddsLookupKey("Ivica Zubac", "dd", 1);
    const legs = buildLegsForPlayer({
      gameId: "401",
      team: "LAC",
      opponent: "DEN",
      playerId: "zubac",
      playerName: "Ivica Zubac",
      headshotUrl: "",
      stats: { pts: 12, reb: 9, ast: 2, threes: 0, minutes: 28 },
      logs: Array.from({ length: 8 }, (_, i) =>
        row({ date: `2026-11-${10 + i}`, gameId: `g${i}`, minutes: 28, pts: 12, reb: 9, ast: 2 })
      ),
      reasons: [],
      tags: [],
      flags: {},
      bestOdds: new Map([[key, { price: 2.2, bookie: "Sportsbet" }]]),
      minEdge: 0.08,
    });
    const dd = legs.find((l) => l.market === "dd");
    expect(dd?.bestPrice).toBe(2.2);
    expect(filterPicksWithSupportiveReasons(legs).some((l) => l.market === "dd")).toBe(true);
  });

  it("dd probability rises when minutes and rebounds rise", () => {
    const season = probDoubleDouble({ pts: 14, reb: 6, ast: 2 });
    const bumped = probDoubleDouble({ pts: 19, reb: 9, ast: 2 });
    expect(bumped).toBeGreaterThan(season);
  });

  it("correlated pricing beats the independent product at a 38-minute projection", () => {
    const means = { pts: 18, reb: 8, ast: 3 };
    expect(probDoubleDouble(means)).toBeGreaterThan(probDoubleDoubleIndependent(means));
  });

  it("dd angle needs lifts in both stats", () => {
    const beneficiaryLogs = Array.from({ length: 20 }, (_, i) =>
      row({
        gameId: `g${i}`,
        minutes: i < 10 ? 39 : 28,
        pts: i < 10 ? 22 : 10,
        reb: i < 10 ? 10 : 4,
        ast: 3,
        fga: i < 10 ? 17 : 8,
      })
    );
    const absentLogs = beneficiaryLogs.map((g) =>
      row({
        gameId: g.gameId,
        minutes: g.minutes >= 32 ? 0 : 34,
        pts: 12,
        reb: 14,
        ast: 1,
      })
    );
    const logsByPlayer = new Map<string, PlayerGameLog[]>([
      ["mcd", beneficiaryLogs],
      ["gob", absentLogs],
    ]);
    const lifts = computeVolumeLifts({
      beneficiaryLogs,
      absentId: "gob",
      logsByPlayer,
      playerId: "mcd",
    });
    expect(lifts).toBeTruthy();
    expect(milestoneDualLiftOk(lifts!, { pts: 19, reb: 8, ast: 3 })).toBe(true);
    const oneStat = { ...lifts!, reb: 0, ast: 0 };
    expect(milestoneDualLiftOk(oneStat, { pts: 19, reb: 8, ast: 3 })).toBe(false);

    const leg: PickLeg = {
      id: "mcd-dd-1",
      gameId: "401",
      team: "MIN",
      opponent: "LAL",
      playerId: "mcd",
      playerName: "McDaniels",
      headshotUrl: "",
      market: "dd",
      line: 1,
      probability: 0.2,
      fairPrice: 5,
      takeAt: 5.4,
      tags: [],
      reasons: [],
    };
    expect(
      attachDoubleDoubleAngleTag(leg, {
        absentId: "gob",
        absentName: "Gobert",
        beneficiaryLogs,
        logsByPlayer,
        projected: { pts: 19, reb: 8, ast: 3 },
        seasonPts: 18.2,
        seasonReb: 6.3,
      })
    ).toBe(true);
    expect(leg.tags).toContain(DD_ANGLE_TAG);
    expect(leg.reasonLine).toMatch(
      /With Gobert out, McDaniels averaged .+ min, .+ pts and .+ reb over \d+ games \(season 18\.2 \/ 6\.3\)/
    );
  });

  it("dd legs settle from the box", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "1",
      playerName: "X",
      headshotUrl: "",
      market: "dd",
      line: 1,
      probability: 0.2,
      fairPrice: 5,
      takeAt: 5.4,
      tags: [],
      reasons: [],
    };
    expect(gradeLegFromBox(leg, { minutes: 36, pts: 19, reb: 11, ast: 3, threes: 1 })).toBe("hit");
    expect(gradeLegFromBox(leg, { minutes: 30, pts: 22, reb: 4, ast: 3, threes: 2 })).toBe("miss");
  });
});
