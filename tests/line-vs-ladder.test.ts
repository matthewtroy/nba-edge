import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types.js";
import {
  classifyPublishedLineKind,
  mainPlayLineOnlyCandidate,
  MAIN_PLAY_LINE_ONLY_PRICE_MIN,
} from "../lib/line-vs-ladder.js";

function leg(id: string, line: number, price: number): PickLeg {
  return {
    id,
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "p1",
    playerName: "Test",
    market: "pts",
    line,
    probability: 0.55,
    fairPrice: 1.8,
    takeAt: 1.9,
    tags: [],
    bookiePrices: { Sportsbet: price },
    bestPrice: price,
    bestBookie: "Sportsbet",
  };
}

describe("line vs ladder classification", () => {
  it("marks lowest $1.50+ rung as LINE and higher as LADDER", () => {
    const catalog = [leg("p1-pts-10", 10, 1.55), leg("p1-pts-15", 15, 2.1), leg("p1-pts-20", 20, 3.5)];
    expect(classifyPublishedLineKind(catalog[0]!, catalog, "Sportsbet")).toBe("LINE");
    expect(classifyPublishedLineKind(catalog[1]!, catalog, "Sportsbet")).toBe("LADDER");
  });

  it("mainPlayLineOnlyCandidate requires LINE band and main stat line", () => {
    const catalog = [leg("p1-pts-10", 10, 1.75), leg("p1-pts-15", 15, 2.0)];
    expect(mainPlayLineOnlyCandidate(catalog[0]!, catalog, "Sportsbet")).toBe(true);
    expect(mainPlayLineOnlyCandidate(catalog[1]!, catalog, "Sportsbet")).toBe(false);
    expect(MAIN_PLAY_LINE_ONLY_PRICE_MIN).toBe(1.6);
  });
});