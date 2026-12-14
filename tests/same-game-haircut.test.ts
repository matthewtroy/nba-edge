import { describe, expect, it } from "vitest";
import type { MultiBet, PickLeg } from "../lib/types";
import {
  SAME_GAME_HAIRCUT_DEFAULT,
  SAME_GAME_SGM_NOTE,
  applySameGameCardPricing,
  legsShareAGame,
} from "../lib/same-game-haircut";

function leg(id: string, gameId: string): PickLeg {
  return {
    id,
    gameId,
    team: "T",
    opponent: "O",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.2,
    tags: [],
    reasons: [],
  };
}

describe("same-game haircut", () => {
  it("detects shared games", () => {
    expect(legsShareAGame([leg("a", "g1"), leg("b", "g2")])).toBe(false);
    expect(legsShareAGame([leg("a", "g1"), leg("b", "g1")])).toBe(true);
  });

  it("applies 0.87 haircut and SGM note only when legs share a game", () => {
    const byId = new Map([
      ["a", leg("a", "g1")],
      ["b", leg("b", "g1")],
      ["c", leg("c", "g2")],
    ]);
    const shared: MultiBet = {
      type: "mainPlay",
      label: "Main Play",
      legs: ["a", "b"],
      combinedProbability: 0.25,
      combinedFairPrice: 4,
      combinedTakeAt: 4.4,
      bestBookie: "Sportsbet",
      bestBookieTotal: 10,
      bookieTotals: { Sportsbet: 10, TAB: 9 },
      summary: "2 angle legs @ Sportsbet",
    };
    const next = applySameGameCardPricing(shared, byId);
    expect(next.bestBookieTotal).toBeCloseTo(10 * SAME_GAME_HAIRCUT_DEFAULT, 5);
    expect(next.bookieTotals?.Sportsbet).toBeCloseTo(10 * SAME_GAME_HAIRCUT_DEFAULT, 5);
    expect(next.summary).toContain(SAME_GAME_SGM_NOTE);
    expect(next.summary).not.toContain("same-game SGM proxy");

    const divers: MultiBet = {
      ...shared,
      legs: ["a", "c"],
      summary: "2 angle legs @ Sportsbet",
    };
    const keep = applySameGameCardPricing(divers, byId);
    expect(keep.bestBookieTotal).toBe(10);
    expect(keep.summary).not.toContain(SAME_GAME_SGM_NOTE);
  });
});
