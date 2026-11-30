import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { gradeLegFromBox, milestoneStatCount } from "../lib/grading";

const baseLeg = (market: "dd" | "td"): PickLeg => ({
  id: "1",
  gameId: "g",
  team: "T",
  opponent: "O",
  playerId: "1",
  playerName: "X",
  headshotUrl: "",
  market,
  line: 1,
  probability: 0.1,
  fairPrice: 10,
  takeAt: 11,
  tags: [],
  reasons: [],
});

describe("DD/TD grading", () => {
  it("pts+ast counts as DD (2 cats ≥10)", () => {
    expect(gradeLegFromBox(baseLeg("dd"), { minutes: 30, pts: 22, reb: 4, ast: 11, threes: 1 })).toBe(
      "hit"
    );
  });

  it("pts+reb+ast counts as TD", () => {
    expect(gradeLegFromBox(baseLeg("td"), { minutes: 32, pts: 14, reb: 12, ast: 10, threes: 0 })).toBe(
      "hit"
    );
  });

  it("9 in one stat is lost for DD", () => {
    expect(
      milestoneStatCount({ minutes: 20, pts: 9, reb: 9, ast: 20, threes: 0 })
    ).toBe(1);
    expect(gradeLegFromBox(baseLeg("dd"), { minutes: 20, pts: 9, reb: 9, ast: 20, threes: 0 })).toBe(
      "miss"
    );
  });
});