import { describe, expect, it } from "vitest";
import { buildMultis } from "../lib/multis";
import { gateMulti } from "../lib/multi-gate";
import { sameGameLegsCompete } from "../lib/clash";
import type { PickLeg, SlateGame } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "gameId" | "playerId" | "playerName" | "market" | "line" | "team">): PickLeg {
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
    startTime: "2026-12-05T00:00:00Z",
    startTimeSydney: "11:00am",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled" as const,
  }));
}

describe("small slate builders", () => {
  it("builds a 3-leg Main Play on a 2-game slate (max 2 per game, angle-ranked)", () => {
    const picks = [
      leg({ id: "a", gameId: "g1", team: "Hawks", playerId: "p1", playerName: "Scorer", market: "pts", line: 20, bestPrice: 1.8, bookiePrices: { Sportsbet: 1.8, TAB: 1.8 } }),
      leg({ id: "b", gameId: "g1", team: "Hawks", playerId: "p2", playerName: "Passer", market: "ast", line: 8, bestPrice: 1.7, bookiePrices: { Sportsbet: 1.7, TAB: 1.7 } }),
      leg({ id: "c", gameId: "g2", team: "Spurs", playerId: "p3", playerName: "Other", market: "reb", line: 8, bestPrice: 1.6, bookiePrices: { Sportsbet: 1.6, TAB: 1.6 } }),
      leg({ id: "d", gameId: "g2", team: "Spurs", playerId: "p4", playerName: "Mate", market: "ast", line: 6, bestPrice: 1.55, bookiePrices: { Sportsbet: 1.55, TAB: 1.55 } }),
      leg({
        id: "more",
        gameId: "g1",
        team: "Hawks",
        playerId: "p5",
        playerName: "Minutes",
        market: "pts",
        line: 15,
        bestPrice: 2.4,
        tags: ["Projected starter"],
        reasons: [{ type: "min", text: "Playing more: 34 min last 5 (28 season)" }],
        bookiePrices: { Sportsbet: 2.4, TAB: 2.4 },
      }),
    ];
    expect(sameGameLegsCompete(picks[0]!, picks[1]!)).toBe(false);
    const { bets } = buildMultis(picks, 2, 300, undefined, [], undefined, slate(["g1", "g2"]));
    const main = bets.find((bet) => bet.type === "mainPlay");
    expect(main?.legs).toHaveLength(3);
    const byGame = new Map<string, number>();
    for (const id of main!.legs) {
      const g = picks.find((p) => p.id === id)!.gameId;
      byGame.set(g, (byGame.get(g) ?? 0) + 1);
    }
    expect([...byGame.values()].every((n) => n <= 2)).toBe(true);
  });

  it("rejects a competing same-game pair", () => {
    const scorer = leg({ id: "a", gameId: "g1", team: "Hawks", playerId: "p1", playerName: "Scorer", market: "pts", line: 20 });
    const teammate = leg({ id: "b", gameId: "g1", team: "Hawks", playerId: "p2", playerName: "Mate", market: "pts", line: 15 });
    const oppBig = leg({ id: "d", gameId: "g1", team: "Spurs", playerId: "p4", playerName: "Big", market: "reb", line: 10 });
    expect(sameGameLegsCompete(scorer, teammate)).toBe(true);
    expect(sameGameLegsCompete(scorer, oppBig)).toBe(true);
    const picks = [
      scorer,
      teammate,
      leg({ id: "c", gameId: "g2", team: "Magic", playerId: "p3", playerName: "Other", market: "reb", line: 8 }),
    ];
    const { bets } = buildMultis(picks, 2, 300, undefined, [], undefined, slate(["g1", "g2"]));
    expect(bets.find((bet) => bet.type === "mainPlay")).toBeUndefined();
  });

  it("steps a booster when only one rung is offered on a small slate", () => {
    const picks = [
      leg({ id: "a", gameId: "g1", team: "Hawks", playerId: "p1", playerName: "Scorer", market: "pts", line: 20, bestPrice: 1.8, bookiePrices: { Sportsbet: 1.8 } }),
      leg({ id: "a2", gameId: "g1", team: "Hawks", playerId: "p1", playerName: "Scorer", market: "pts", line: 25, bestPrice: 2.4, fairPrice: 1.9, bookiePrices: { Sportsbet: 2.4 } }),
      leg({ id: "b", gameId: "g1", team: "Hawks", playerId: "p2", playerName: "Passer", market: "ast", line: 8, bestPrice: 1.7, bookiePrices: { Sportsbet: 1.7 } }),
      leg({ id: "c", gameId: "g2", team: "Spurs", playerId: "p3", playerName: "Other", market: "reb", line: 8, bestPrice: 1.6, bookiePrices: { Sportsbet: 1.6 } }),
      leg({ id: "d", gameId: "g2", team: "Spurs", playerId: "p4", playerName: "Mate", market: "ast", line: 6, bestPrice: 1.55, bookiePrices: { Sportsbet: 1.55 } }),
    ];
    const { bets } = buildMultis(picks, 2, 300, undefined, [], undefined, slate(["g1", "g2"]));
    const main = bets.find((bet) => bet.type === "mainPlay");
    expect(main).toBeDefined();
    if (main!.legs.includes("a")) {
      expect(bets.find((bet) => bet.type === "booster")).toBeDefined();
    }
  });

  it("builds a cross-game SGM on two priced games", () => {
    const picks = [
      leg({ id: "a", gameId: "g1", team: "Hawks", playerId: "p1", playerName: "Scorer", market: "pts", line: 20, bestPrice: 1.7, bookiePrices: { Sportsbet: 1.7 } }),
      leg({ id: "b", gameId: "g2", team: "Spurs", playerId: "p2", playerName: "Other", market: "ast", line: 8, bestPrice: 1.6, bookiePrices: { Sportsbet: 1.6 } }),
    ];
    const { bets, notBuilt } = buildMultis(picks, 2, 300, undefined, [], undefined, slate(["g1", "g2"]));
    const cross = bets.find((bet) => bet.type === "crossGameSgm");
    expect(cross?.legs.length).toBe(2);
    expect(notBuilt.find((row) => row.type === "crossGameSgm")).toBeUndefined();
  });

  it("builds a Best SGM from two angle legs under 24 minutes", () => {
    const picks = [
      leg({
        id: "a",
        gameId: "g1",
        team: "Hawks",
        playerId: "p1",
        playerName: "Scorer",
        market: "pts",
        line: 20,
        projectedMinutes: 19,
        bestPrice: 1.6,
        bookiePrices: { Sportsbet: 1.6 },
      }),
      leg({
        id: "b",
        gameId: "g1",
        team: "Hawks",
        playerId: "p2",
        playerName: "Passer",
        market: "ast",
        line: 8,
        projectedMinutes: 19,
        bestPrice: 1.5,
        bookiePrices: { Sportsbet: 1.5 },
      }),
    ];
    const { bets } = buildMultis(picks, 1, 300, undefined, [], undefined, slate(["g1"]));
    const sgm = bets.find((bet) => bet.type === "boostSgm");
    expect(sgm?.legs).toEqual(expect.arrayContaining(["a", "b"]));
    const byId = new Map(picks.map((row) => [row.id, row]));
    const gated = gateMulti(
      sgm!,
      sgm!.legs.map((id) => byId.get(id)!)
    );
    expect(gated.violations.join(" ")).not.toMatch(/<24/);
    expect(gated.ok).toBe(true);
  });

  it("builds a Q1 multi from the two games on a small slate", () => {
    const q1 = (id: string, gameId: string, name: string): PickLeg =>
      leg({
        id,
        gameId,
        team: name,
        playerId: id,
        playerName: name,
        market: "q1pts",
        line: 5,
        fairPrice: 1.5,
        bestPrice: 1.7,
        bookiePrices: { Sportsbet: 1.7 },
        projectedMinutes: 32,
      });
    const { bets } = buildMultis(
      [q1("a", "g1", "One"), q1("b", "g2", "Two")],
      2,
      300,
      undefined,
      [],
      undefined,
      slate(["g1", "g2"])
    );
    const q1Bet = bets.find((bet) => bet.type === "q1Multi");
    expect(q1Bet?.legs.length).toBe(2);
  });

  it("builds a single-leg longshot from the best eligible angle", () => {
    const absenceAst =
      "Star out → 8.0 ast in 5 games without him (vs 4.0 avg), 34 min";
    const absencePts =
      "Star out → 32.0 pts in 5 games without him (vs 22.0 avg), 34 min";
    const picks = [
      leg({
        id: "a",
        gameId: "g1",
        team: "Hawks",
        playerId: "p1",
        playerName: "Scorer",
        market: "pts",
        line: 25,
        probability: 0.28,
        fairPrice: 3.57,
        bestPrice: 4.5,
        bookiePrices: { Sportsbet: 4.5 },
        reasons: [
          { type: "injury", text: absencePts },
          { type: "form", text: "7/10 at line" },
        ],
        reasonLine: absencePts,
      }),
      leg({
        id: "b",
        gameId: "g1",
        team: "Hawks",
        playerId: "p2",
        playerName: "Passer",
        market: "ast",
        line: 10,
        probability: 0.32,
        fairPrice: 3.12,
        bestPrice: 4.6,
        bookiePrices: { Sportsbet: 4.6 },
        reasons: [
          { type: "injury", text: absenceAst },
          { type: "form", text: "6/10 at line" },
        ],
        reasonLine: absenceAst,
      }),
    ];
    const { bets } = buildMultis(picks, 2, 300, undefined, [], undefined, slate(["g1"]));
    const shot = bets.find((bet) => bet.type === "longshot");
    expect(shot?.legs).toHaveLength(1);
    expect(["a", "b"]).toContain(shot?.legs[0]);
  });
});
