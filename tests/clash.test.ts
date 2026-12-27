import { describe, it, expect } from "vitest";
import { legsClash, sameGameSgmLegsClash } from "../lib/clash";
import type { PickLeg } from "../lib/types";

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "gameId" | "team" | "playerId" | "market">): PickLeg {
  return {
    opponent: "X",
    playerName: "P",
    headshotUrl: "",
    line: 10,
    probability: 0.6,
    fairPrice: 1.67,
    takeAt: 1.8,
    tags: [],
    reasons: [],
    ...partial,
  };
}

describe("clash rules", () => {
  it("reb vs opposing pts", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "reb" });
    const b = leg({ id: "2", gameId: "g", team: "B", playerId: "p2", market: "pts" });
    expect(legsClash(a, b)).toBe(true);
  });

  it("two rebounds same game", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "reb" });
    const b = leg({ id: "2", gameId: "g", team: "B", playerId: "p2", market: "reb" });
    expect(legsClash(a, b)).toBe(true);
  });

  it("two pts same team", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "pts" });
    const b = leg({ id: "2", gameId: "g", team: "A", playerId: "p2", market: "pts" });
    expect(legsClash(a, b)).toBe(true);
  });

  it("q1 pts and q1 ast same player", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "q1pts" });
    const b = leg({ id: "2", gameId: "g", team: "A", playerId: "p1", market: "q1ast" });
    expect(legsClash(a, b)).toBe(true);
  });

  it("same player two legs", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "pts" });
    const b = leg({ id: "2", gameId: "g", team: "A", playerId: "p1", market: "ast" });
    expect(legsClash(a, b)).toBe(true);
  });
});

describe("same-game SGM clash", () => {
  it("blocks two pts same team (same rules as card multis)", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "pts" });
    const b = leg({ id: "2", gameId: "g", team: "A", playerId: "p2", market: "pts" });
    expect(sameGameSgmLegsClash(a, b)).toBe(true);
  });

  it("blocks opposing reb vs ast on same-game SGM", () => {
    const reb = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "reb" });
    const ast = leg({ id: "2", gameId: "g", team: "B", playerId: "p2", market: "ast" });
    expect(sameGameSgmLegsClash(reb, ast)).toBe(true);
  });

  it("blocks same player same market", () => {
    const a = leg({ id: "1", gameId: "g", team: "A", playerId: "p1", market: "pts", line: 20 });
    const b = leg({ id: "2", gameId: "g", team: "A", playerId: "p1", market: "pts", line: 25 });
    expect(sameGameSgmLegsClash(a, b)).toBe(true);
  });

  it("blocks competing teammate rebounders below 10+ rungs", () => {
    const a = leg({
      id: "1",
      gameId: "g",
      team: "A",
      playerId: "p1",
      market: "reb",
      line: 10,
      seasonAvg: { pts: 10, reb: 11, ast: 2, threes: 0 },
    });
    const b = leg({
      id: "2",
      gameId: "g",
      team: "A",
      playerId: "p2",
      market: "reb",
      line: 6,
      seasonAvg: { pts: 6, reb: 7, ast: 1, threes: 0 },
    });
    expect(sameGameSgmLegsClash(a, b)).toBe(true);
  });
});