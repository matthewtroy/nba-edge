import { describe, expect, it } from "vitest";
import { buildMultis } from "../lib/multis";
import { gateMulti } from "../lib/multi-gate";
import { sameGameLegsCompete } from "../lib/clash";
import type { PickLeg, SlateGame } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function leg(
  partial: Partial<PickLeg> & Pick<PickLeg, "id" | "gameId" | "playerId" | "playerName" | "market" | "line" | "team">
): PickLeg {
  const price = partial.bestPrice ?? 1.8;
  return {
    headshotUrl: "",
    opponent: "Opp",
    probability: 0.62,
    fairPrice: 1.4,
    takeAt: 1.5,
    starter: true,
    starterEligible: true,
    projectedMinutes: 32,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "tracking", text: "Shot volume up: 12 FGA last 5" },
      { type: "matchup", text: "Soft defence rank 8" },
    ],
    confluence: 2,
    signals: { PRICE: { active: true }, FORM: { active: true, label: "L10 65%" } },
    bookiePrices: { Sportsbet: price, TAB: price },
    bestBookie: "Sportsbet",
    bestPrice: price,
    reasonLine: "Angle on this stat",
    recentTenVsLine: Array(10).fill("hit") as PickLeg["recentTenVsLine"],
    ...partial,
  };
}

function slate(ids: string[]): SlateGame[] {
  return ids.map((id) => ({
    id,
    awayTeam: "Away",
    homeTeam: "Home",
    homeTeamId: "1",
    awayTeamId: "2",
    startTime: "2026-12-06T00:00:00Z",
    startTimeSydney: "11:00am",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled" as const,
  }));
}

function maxPerGame(legIds: string[], picks: PickLeg[]): number {
  const byId = new Map(picks.map((p) => [p.id, p]));
  const counts = new Map<string, number>();
  for (const id of legIds) {
    const g = byId.get(id)!.gameId;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return Math.max(0, ...counts.values());
}

describe("Main Play structure (all slate sizes)", () => {
  it("6 Dec-style 2-game slate: 3 strongest legs, max 2 per game", () => {
    const picks = [
      leg({ id: "a", gameId: "g1", team: "BOS", playerId: "p1", playerName: "A", market: "pts", line: 20 }),
      leg({ id: "b", gameId: "g1", team: "BOS", playerId: "p2", playerName: "B", market: "ast", line: 8, bestPrice: 1.7 }),
      leg({ id: "c", gameId: "g2", team: "POR", playerId: "p3", playerName: "C", market: "reb", line: 8, bestPrice: 1.6 }),
      leg({ id: "d", gameId: "g2", team: "POR", playerId: "p4", playerName: "D", market: "ast", line: 6, bestPrice: 1.55 }),
      leg({
        id: "weak",
        gameId: "g1",
        team: "BOS",
        playerId: "p5",
        playerName: "Weak",
        market: "pts",
        line: 12,
        bestPrice: 1.52,
        probability: 0.51,
        tags: ["Projected starter"],
        reasons: [{ type: "min", text: "Minutes bump" }],
      }),
    ];
    expect(sameGameLegsCompete(picks[0]!, picks[1]!)).toBe(false);
    const { bets } = buildMultis(picks, 2, 300, undefined, [], undefined, slate(["g1", "g2"]));
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main?.legs).toHaveLength(3);
    expect(maxPerGame(main!.legs, picks)).toBeLessThanOrEqual(2);
    expect(main!.legs).not.toContain("weak");
  });

  it("5-game slate: 3 legs by angle strength, max 1 per team", () => {
    const picks = [
      leg({ id: "g1a", gameId: "g1", team: "T1", playerId: "a", playerName: "G1A", market: "pts", line: 20 }),
      leg({ id: "g1b", gameId: "g1", team: "T1", playerId: "b", playerName: "G1B", market: "ast", line: 7, bestPrice: 1.65 }),
      leg({ id: "g2a", gameId: "g2", team: "T2", playerId: "c", playerName: "G2A", market: "reb", line: 8, bestPrice: 1.7 }),
      leg({ id: "g3a", gameId: "g3", team: "T3", playerId: "d", playerName: "G3A", market: "pts", line: 18, bestPrice: 1.75 }),
      leg({ id: "g4a", gameId: "g4", team: "T4", playerId: "e", playerName: "G4A", market: "ast", line: 6, bestPrice: 1.6 }),
      leg({ id: "g5a", gameId: "g5", team: "T5", playerId: "f", playerName: "G5A", market: "reb", line: 9, bestPrice: 1.55 }),
    ];
    const { bets } = buildMultis(picks, 5, 300, undefined, [], undefined, slate(["g1", "g2", "g3", "g4", "g5"]));
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main?.legs).toHaveLength(3);
    const teams = main!.legs.map((id) => picks.find((p) => p.id === id)!.team);
    expect(new Set(teams).size).toBe(teams.length);
    const gamesUsed = new Set(main!.legs.map((id) => picks.find((p) => p.id === id)!.gameId));
    expect(gamesUsed.size).toBeGreaterThanOrEqual(2);
  });

  it("gate rejects more than one leg from the same team on 3+ game slates", () => {
    const picks = [
      leg({ id: "a", gameId: "g1", team: "T", playerId: "p1", playerName: "A", market: "pts", line: 20 }),
      leg({ id: "b", gameId: "g1", team: "T", playerId: "p2", playerName: "B", market: "ast", line: 8 }),
      leg({ id: "c", gameId: "g2", team: "U", playerId: "p3", playerName: "C", market: "reb", line: 6 }),
    ];
    const multi = {
      type: "mainPlay" as const,
      label: "Main Play",
      legs: ["a", "b", "c"],
      combinedProbability: 0.2,
      combinedFairPrice: 5,
      combinedTakeAt: 5.5,
    };
    const legs = multi.legs.map((id) => picks.find((p) => p.id === id)!);
    const gated = gateMulti(multi, legs, undefined, undefined, undefined, 7);
    expect(gated.ok).toBe(false);
    expect(gated.violations.some((v) => /more than 1 leg from/i.test(v))).toBe(true);
  });

  it("1-game slate: 3-leg Main Play (max 2/team, no competing) + Booster; Cross SGM not built", () => {
    const picks = [
      leg({
        id: "sas-pts",
        gameId: "nba-cup-final",
        team: "SAS",
        playerId: "p1",
        playerName: "Wemby",
        market: "pts",
        line: 22,
        bestPrice: 1.85,
        bookiePrices: { Sportsbet: 1.85, TAB: 1.85 },
      }),
      leg({
        id: "sas-pts-boost",
        gameId: "nba-cup-final",
        team: "SAS",
        playerId: "p1",
        playerName: "Wemby",
        market: "pts",
        line: 27,
        bestPrice: 2.4,
        fairPrice: 1.9,
        bookiePrices: { Sportsbet: 2.4, TAB: 2.4 },
      }),
      leg({
        id: "sas-ast",
        gameId: "nba-cup-final",
        team: "SAS",
        playerId: "p2",
        playerName: "Castle",
        market: "ast",
        line: 5,
        bestPrice: 1.75,
        bookiePrices: { Sportsbet: 1.75, TAB: 1.75 },
      }),
      leg({
        id: "sas-ast-boost",
        gameId: "nba-cup-final",
        team: "SAS",
        playerId: "p2",
        playerName: "Castle",
        market: "ast",
        line: 7,
        bestPrice: 2.3,
        fairPrice: 1.85,
        bookiePrices: { Sportsbet: 2.3, TAB: 2.3 },
      }),
      leg({
        id: "bos-reb",
        gameId: "nba-cup-final",
        team: "BOS",
        playerId: "p3",
        playerName: "Horford",
        market: "reb",
        line: 7,
        bestPrice: 1.7,
        bookiePrices: { Sportsbet: 1.7, TAB: 1.7 },
      }),
      leg({
        id: "bos-reb-boost",
        gameId: "nba-cup-final",
        team: "BOS",
        playerId: "p3",
        playerName: "Horford",
        market: "reb",
        line: 9,
        bestPrice: 2.2,
        fairPrice: 1.8,
        bookiePrices: { Sportsbet: 2.2, TAB: 2.2 },
      }),
      leg({
        id: "bos-ast",
        gameId: "nba-cup-final",
        team: "BOS",
        playerId: "p4",
        playerName: "White",
        market: "ast",
        line: 5,
        bestPrice: 1.65,
        bookiePrices: { Sportsbet: 1.65, TAB: 1.65 },
      }),
      leg({
        id: "bos-ast-boost",
        gameId: "nba-cup-final",
        team: "BOS",
        playerId: "p4",
        playerName: "White",
        market: "ast",
        line: 7,
        bestPrice: 2.15,
        fairPrice: 1.75,
        bookiePrices: { Sportsbet: 2.15, TAB: 2.15 },
      }),
      leg({
        id: "contingent-q",
        gameId: "nba-cup-final",
        team: "BOS",
        playerId: "p5",
        playerName: "Backup",
        market: "pts",
        line: 12,
        bestPrice: 1.9,
        bookiePrices: { Sportsbet: 1.9, TAB: 1.9 },
        questionableUsageBlocked: true,
        reasons: [{ type: "injury", text: "If Tatum sits: Backup 18.0 pts in 4 games without him" }],
      }),
    ];
    expect(sameGameLegsCompete(picks[0]!, picks[4]!)).toBe(true);
    expect(sameGameLegsCompete(picks[0]!, picks[2]!)).toBe(false);
    expect(sameGameLegsCompete(picks[0]!, picks[6]!)).toBe(false);

    const cup = slate(["nba-cup-final"]);
    cup[0]!.awayTeam = "San Antonio Spurs";
    cup[0]!.homeTeam = "Boston Celtics";
    const { bets, notBuilt } = buildMultis(picks, 1, 300, undefined, [], undefined, cup);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main?.legs).toHaveLength(3);
    expect(main!.legs.every((id) => picks.find((p) => p.id === id)!.gameId === "nba-cup-final")).toBe(
      true
    );
    expect(main!.legs).not.toContain("contingent-q");
    const teams = main!.legs.map((id) => picks.find((p) => p.id === id)!.team);
    const perTeam = new Map<string, number>();
    for (const t of teams) perTeam.set(t, (perTeam.get(t) ?? 0) + 1);
    expect([...perTeam.values()].every((n) => n <= 2)).toBe(true);
    expect(Math.max(...perTeam.values())).toBeGreaterThanOrEqual(1);
    const mainLegs = main!.legs.map((id) => picks.find((p) => p.id === id)!);
    for (let i = 0; i < mainLegs.length; i++) {
      for (let j = i + 1; j < mainLegs.length; j++) {
        expect(sameGameLegsCompete(mainLegs[i]!, mainLegs[j]!)).toBe(false);
      }
    }
    const gated = gateMulti(main!, mainLegs, undefined, undefined, undefined, 1);
    expect(gated.ok).toBe(true);

    const booster = bets.find((b) => b.type === "booster");
    expect(booster).toBeDefined();
    expect(booster!.legs.length).toBeGreaterThanOrEqual(3);

    expect(bets.find((b) => b.type === "crossGameSgm")).toBeUndefined();
    expect(
      notBuilt.some(
        (n) => n.type === "crossGameSgm" && /single-game slate/i.test(n.reason)
      )
    ).toBe(true);
  });
});