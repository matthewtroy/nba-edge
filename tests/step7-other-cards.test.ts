import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  LONGSHOT_NOT_BUILT_HEADING,
  longshotHitLineTwiceInLast10,
  longshotLegMeetsPublishRules,
  longshotPriceBeatsCorrectedFair,
  summarizeLongshotNotBuilt,
} from "../lib/longshot-card";
import {
  booster3pmStepWithinOneRung,
  boosterAllPointsBlocked,
} from "../lib/booster-card-rules";
import { blowoutSpreadLegNote } from "../lib/blowout-leg-note";
import { legsClash, sameGameSgmLegsClash } from "../lib/clash";
import { edgeFairPrice } from "../lib/leg-edge-fair";

function leg(
  partial: Partial<PickLeg> & Pick<PickLeg, "id" | "market" | "line">
): PickLeg {
  return {
    gameId: "g1",
    team: "Home",
    opponent: "Away",
    playerId: partial.id.split("-")[0] ?? "p1",
    playerName: "Player One",
    headshotUrl: "",
    probability: 0.35,
    modelProbability: 0.35,
    fairPrice: 2.86,
    takeAt: 3.1,
    tags: ["playbook:R1"],
    reasons: [
      {
        type: "injury",
        text: "30.0 pts in 8 games without him (vs 22.0 avg)",
      },
    ],
    starter: true,
    starterEligible: true,
    recentTenVsLine: ["hit", "hit", "miss", "hit", "miss", "hit", "miss", "miss", "hit", "miss"],
    lastTenStatValues: [12, 11, 8, 14, 7, 13, 6, 9, 15, 5],
    ...partial,
  };
}

describe("longshot publish rules", () => {
  it("requires starter, L10 hits, angle, and price above corrected fair", () => {
    const angle = leg({
      id: "p1-pts-10",
      market: "pts",
      line: 10,
      bestPrice: 12,
      bookiePrices: { Sportsbet: 12 },
    });
    expect(longshotHitLineTwiceInLast10(angle)).toBe(true);
    const gate = longshotLegMeetsPublishRules(angle, "Sportsbet");
    expect(gate.ok).toBe(true);
    expect(longshotPriceBeatsCorrectedFair(angle, "Sportsbet")).toBe(true);
    expect(edgeFairPrice(angle)).toBeGreaterThan(1);
  });

  it("rejects when price is below corrected fair", () => {
    const low = leg({
      id: "p1-pts-20",
      market: "pts",
      line: 20,
      probability: 0.15,
      fairPrice: 6.67,
      bestPrice: 5,
      bookiePrices: { Sportsbet: 5 },
      lastTenStatValues: [22, 21, 19, 24, 18, 23, 20, 25, 22, 21],
    });
    expect(longshotPriceBeatsCorrectedFair(low, "Sportsbet")).toBe(false);
    expect(longshotLegMeetsPublishRules(low, "Sportsbet").ok).toBe(false);
  });

  it("summarize begins with No longshot today", () => {
    const msg = summarizeLongshotNotBuilt([], []);
    expect(msg.startsWith(LONGSHOT_NOT_BUILT_HEADING)).toBe(true);
  });
});

describe("booster card rules", () => {
  it("blocks all-points booster combos", () => {
    const legs = [
      leg({ id: "a-pts-10", market: "pts", line: 10 }),
      leg({ id: "b-pts-12", market: "pts", line: 12, playerId: "p2", playerName: "Player Two" }),
    ];
    expect(boosterAllPointsBlocked(legs)).toBe(true);
    expect(boosterAllPointsBlocked([legs[0]!, leg({ ...legs[1]!, market: "reb", id: "b-reb-6", line: 6 })])).toBe(
      false
    );
  });

  it("caps 3pm booster steps to one rung", () => {
    const main = leg({ id: "p1-3pm-2", market: "3pm", line: 2 });
    const ok = leg({ ...main, id: "p1-3pm-3", line: 3 });
    const high = leg({ ...main, id: "p1-3pm-4", line: 4 });
    expect(booster3pmStepWithinOneRung(main, ok)).toBe(true);
    expect(booster3pmStepWithinOneRung(main, high)).toBe(false);
  });
});

describe("clash rules (lib/clash.ts)", () => {
  it("blocks opposing reb vs points (legsClash)", () => {
    const reb = leg({ id: "r-reb-8", market: "reb", line: 8, team: "Home", playerId: "r1" });
    const pts = leg({ id: "s-pts-15", market: "pts", line: 15, team: "Away", playerId: "s1" });
    expect(legsClash(reb, pts)).toBe(true);
  });

  it("blocks two teammate scorers on points", () => {
    const a = leg({ id: "a-pts-12", market: "pts", line: 12, playerId: "p1" });
    const b = leg({
      id: "b-pts-14",
      market: "pts",
      line: 14,
      playerId: "p2",
      playerName: "Player Two",
    });
    expect(legsClash(a, b)).toBe(true);
    expect(sameGameSgmLegsClash(a, b)).toBe(false);
  });

  it("allows passer assists with teammate points", () => {
    const ast = leg({ id: "p1-ast-6", market: "ast", line: 6, playerId: "p1" });
    const pts = leg({
      id: "p2-pts-15",
      market: "pts",
      line: 15,
      playerId: "p2",
      playerName: "Player Two",
    });
    expect(legsClash(ast, pts)).toBe(false);
    expect(sameGameSgmLegsClash(ast, pts)).toBe(false);
  });
});

describe("blowout leg note", () => {
  it("adds short copy at spread 9+", () => {
    expect(blowoutSpreadLegNote(-9.5)).toMatch(/Blowout note/);
    expect(blowoutSpreadLegNote(-8)).toBeNull();
  });
});