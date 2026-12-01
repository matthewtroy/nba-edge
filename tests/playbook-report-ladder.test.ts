import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { probabilityLadderViolations } from "../lib/model-probability-ladder";

function mockLeg(id: string, line: number, p: number, market: PickLeg["market"] = "pts"): PickLeg {
  return {
    id,
    gameId: "g",
    team: "A",
    opponent: "B",
    playerId: "p1",
    playerName: "Player",
    headshotUrl: "",
    market,
    line,
    probability: p,
    fairPrice: 1 / p,
    takeAt: 1 / p,
    tags: [],
    reasons: [],
    bestPrice: 1 / p,
    bestBookie: "TAB",
  };
}

describe("playbook report — ladder violations only", () => {
  it("flags violations and leaves clean player-market ladders empty", () => {
    const picks = [
      mockLeg("p1-pts-10", 10, 0.55),
      mockLeg("p1-pts-15", 15, 0.52),
      mockLeg("p1-pts-20", 20, 0.58),
    ];
    const v = probabilityLadderViolations(picks);
    expect(v.length).toBeGreaterThan(0);
    const clean = [
      mockLeg("p1-pts-10", 10, 0.55),
      mockLeg("p1-pts-15", 15, 0.48),
      mockLeg("p1-pts-20", 20, 0.4),
    ];
    expect(probabilityLadderViolations(clean)).toEqual([]);
  });
});