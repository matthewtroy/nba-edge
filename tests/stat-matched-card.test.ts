import { describe, expect, it } from "vitest";
import { statMatchedAngles, type VolumeLifts } from "../lib/absence-angle-engine";
import { bestPlayForPick } from "../lib/playbook/play-priority";
import type { PlaybookSituation } from "../lib/playbook/types";
import {
  cappedStarterProductionOk,
  clearsMinutesFloor,
} from "../lib/capped-starter-minutes";
import { gateLineViolation, qualifiesCrossBoostLeg } from "../lib/main-play-eligibility";
import {
  qualifiesPlaybookDoubleUpStructural,
  qualifiesPlaybookMainLeg,
  qualifiesPlaybookMainStarterSlot,
} from "../lib/playbook-official-eligibility";
import { gateMulti } from "../lib/multi-gate";
import { freezeValueSingles, VALUE_SINGLE_MAX } from "../lib/value-leg-track";
import type { MultiBet, PickLeg, PlayerGameLog } from "../lib/types";

function lifts(over: Partial<VolumeLifts>): VolumeLifts {
  return {
    min: 0,
    started: 0,
    fga: 0,
    fg3a: 0,
    fta: 0,
    usage: 0,
    pts: 0,
    reb: 0,
    ast: 0,
    threes: 0,
    q1pts: 0,
    q1reb: 0,
    q1ast: 0,
    potAst: 0,
    rebChances: 0,
    trackingSource: "none",
    withoutN: 4,
    withN: 4,
    confidence: 0.7,
    consistency: 0.5,
    recency: 0.5,
    ...over,
  };
}

function game(stat: Partial<PlayerGameLog>): PlayerGameLog {
  return {
    gameId: stat.gameId ?? "g",
    date: stat.date ?? "2026-11-01",
    opponent: "X",
    minutes: 30,
    pts: 10,
    reb: 4,
    ast: 3,
    threes: 1,
    ...stat,
  };
}

function leg(over: Partial<PickLeg>): PickLeg {
  return {
    id: "nurkic-ast-7",
    playerId: "3102530",
    playerName: "Jusuf Nurkic",
    gameId: "401910089",
    team: "Utah Jazz",
    market: "ast",
    line: 7,
    probability: 0.62,
    fairPrice: 1.6,
    takeAt: 1.73,
    bestPrice: 1.87,
    bestBookie: "Sportsbet",
    bookiePrices: { Sportsbet: 1.87 },
    tags: ["Projected starter", "R1-ramp", "playbook:R4"],
    reasons: [{ type: "injury", text: "Markkanen out: Nurkic 11.0 ast, 19 min in 3 games without him (season 11.0)" }],
    projectedMinutes: 19,
    starter: true,
    starterEligible: true,
    ...over,
  } as PickLeg;
}

describe("stat-matched card", () => {
  it("leaves a reb leg untagged when the only lift is points", () => {
    const without = [0, 1, 2, 3].map((i) =>
      game({ gameId: `w${i}`, date: `2026-11-0${i + 1}`, pts: 23, reb: 5.1, minutes: 36 })
    );
    const baseline = [0, 1, 2, 3].map((i) =>
      game({ gameId: `b${i}`, date: `2026-10-0${i + 1}`, pts: 14.9, reb: 5.1, minutes: 28 })
    );
    const angles = statMatchedAngles({
      lifts: lifts({ pts: 0.2 }),
      headline: "Mykhailiuk out: Peterson 23.0 pts, 36 min in 4 games without him (season 14.9)",
      without,
      baseline,
      absentName: "Svi Mykhailiuk",
      beneficiaryName: "Darryn Peterson",
    });
    expect(angles.map((a) => a.market)).toEqual(["pts"]);
    expect(angles[0]?.headline).toMatch(/23\.0 pts,/);
    expect(angles[0]?.headline).not.toMatch(/reb,/);
    const situations: PlaybookSituation[] = angles.map((a) => ({
      play: a.play,
      team: "Utah Jazz",
      headline: a.headline,
      causePlayerIds: ["svi"],
      beneficiaryPlayerIds: ["peterson"],
      evidence: [a.headline],
      markets: [a.market],
    }));
    const reb = leg({
      id: "peterson-reb-5",
      playerId: "peterson",
      playerName: "Darryn Peterson",
      market: "reb",
      line: 5,
      tags: [],
    });
    expect(bestPlayForPick(reb, situations)).toBeNull();
  });

  it("drops an ast tag when the with and without numbers match and usage did not lift", () => {
    const row = (id: string, fga: number) =>
      game({ gameId: id, ast: 11, fga, fta: 0, minutes: 20, pts: 10, reb: 8 });
    const angles = statMatchedAngles({
      lifts: null,
      headline: "Markkanen out: Nurkic 11.0 ast, 20 min in 3 games without him (season 11.0)",
      without: [row("w0", 6), row("w1", 6), row("w2", 6)],
      baseline: [row("b0", 6), row("b1", 6), row("b2", 6)],
      absentName: "Lauri Markkanen",
      beneficiaryName: "Jusuf Nurkic",
      withSample: 0,
    });
    expect(angles).toEqual([]);
  });

  it("names both usage numbers when assists are flat and usage lifted", () => {
    const row = (id: string, fga: number) =>
      game({ gameId: id, ast: 11, fga, fta: 0, minutes: 20, pts: 10, reb: 8 });
    const angles = statMatchedAngles({
      lifts: null,
      headline: "Markkanen out: Nurkic 11.0 ast, 20 min in 3 games without him (season 11.0)",
      without: [row("w0", 9), row("w1", 9), row("w2", 9)],
      baseline: [row("b0", 4), row("b1", 4), row("b2", 4)],
      absentName: "Lauri Markkanen",
      beneficiaryName: "Jusuf Nurkic",
      withSample: 0,
    });
    expect(angles.map((a) => a.market)).toEqual(["ast"]);
    expect(angles[0]?.headline).toMatch(/usage 9\.0 \(season 4\.0\)/);
  });

  it("lets Nurkic ast 7+ through the minutes gates as a capped projected starter", () => {
    const nurkic = leg({});
    expect(cappedStarterProductionOk(nurkic)).toBe(true);
    expect(clearsMinutesFloor(nurkic, 24)).toBe(true);
    expect(qualifiesPlaybookMainStarterSlot(nurkic)).toBe(true);
    expect(qualifiesPlaybookMainLeg(nurkic, "Sportsbet")).toBe(true);
    expect(qualifiesPlaybookDoubleUpStructural(nurkic)).toBe(true);
    expect(qualifiesCrossBoostLeg(nurkic, "Sportsbet")).toBe(true);
    expect(gateLineViolation(nurkic, false, { mainPlay: true })).toBeNull();
    expect(gateLineViolation(nurkic, false)).toBeNull();
    const multi: MultiBet = {
      type: "boostSgm",
      label: "Best SGM",
      legs: [nurkic.id],
      combinedProbability: 0.62,
      combinedFairPrice: 1.6,
      combinedTakeAt: 1.73,
      bestBookie: "Sportsbet",
      bestBookieTotal: 1.87,
      bookieTotals: { Sportsbet: 1.87 },
      summary: "",
    };
    const gated = gateMulti(multi, [nurkic]);
    expect(gated.violations.join(" ")).not.toMatch(/<24/);
    const capped = leg({
      tags: ["Projected starter", "playbook:R4"],
      projectedMinutes: 18.7,
      probability: 0.636,
    });
    expect(clearsMinutesFloor(capped, 24)).toBe(true);
    expect(qualifiesPlaybookMainStarterSlot(capped)).toBe(true);
    const short = leg({ tags: ["playbook:R4"], projectedMinutes: 19 });
    expect(clearsMinutesFloor(short, 24)).toBe(false);
  });

  it("caps Value Singles at 10 and drops prices over $6", () => {
    const picks: PickLeg[] = [];
    for (let i = 0; i < 12; i++) {
      picks.push(
        leg({
          id: `v-${i}`,
          playerId: `p${i}`,
          playerName: `Player ${i}`,
          market: "pts",
          line: 15,
          fairPrice: 1.5,
          probability: 0.6,
          bookiePrices: { Sportsbet: 1.7 + i * 0.05 },
          tags: ["playbook:R3"],
          reasons: [{ type: "injury", text: "Out: sample 16.0 pts, 30 min" }],
        })
      );
    }
    picks.push(
      leg({
        id: "bam-3pm-4",
        playerId: "bam",
        playerName: "Bam Adebayo",
        market: "3pm",
        line: 4,
        fairPrice: 8,
        bookiePrices: { Sportsbet: 18 },
        tags: ["playbook:R3"],
      })
    );
    picks.push(
      leg({
        id: "td-81",
        playerId: "td",
        market: "td",
        line: 1,
        fairPrice: 20,
        bookiePrices: { Sportsbet: 81 },
        tags: ["playbook:R6"],
      })
    );
    const singles = freezeValueSingles(picks);
    expect(singles.length).toBeLessThanOrEqual(VALUE_SINGLE_MAX);
    expect(singles).toHaveLength(10);
    expect(singles.every((s) => s.price >= 1.5 && s.price <= 6)).toBe(true);
    expect(singles.map((s) => s.id)).not.toContain("bam-3pm-4");
    expect(singles.map((s) => s.id)).not.toContain("td-81");
  });
});
