import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";

describe("spot-check selection rules", () => {
  it("LAC Beal pool ignores opponent-only Clippers match", () => {
    const opponentClippersLeg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "Golden State Warriors",
      opponent: "LA Clippers",
      playerId: "dray",
      playerName: "Draymond Green",
      market: "ast",
    } as PickLeg;
    const lacLeg: PickLeg = {
      ...opponentClippersLeg,
      id: "y",
      team: "LA Clippers",
      playerId: "kawhi",
      playerName: "Kawhi Leonard",
    };
    const pool = [opponentClippersLeg, lacLeg].filter(
      (p) => /Clippers|LAC/i.test(p.team) && p.market === "ast"
    );
    expect(pool).toHaveLength(1);
    expect(pool[0]!.playerName).toBe("Kawhi Leonard");
  });
});