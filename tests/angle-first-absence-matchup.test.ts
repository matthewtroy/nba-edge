import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { buildLegAngles } from "../lib/leg-angle";
import { MATCHUP_COUNTS_AS_ANGLE } from "../lib/angle-first-config";

describe("angle detection", () => {
  it("counts log W/W questionable boost as ABSENCE", () => {
    const leg: PickLeg = {
      id: "1-ast-5",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "1",
      playerName: "Beneficiary",
      headshotUrl: "",
      market: "ast",
      line: 5,
      probability: 0.45,
      fairPrice: 2.1,
      takeAt: 2.15,
      tags: [],
      reasons: [{ type: "injury", text: "Reaves questionable → +1.2 ast" }],
    };
    const angles = buildLegAngles({ leg });
    expect(angles.some((a) => a.kind === "ABSENCE")).toBe(true);
  });

  it("excludes matchup from angles when MATCHUP_COUNTS_AS_ANGLE is false", () => {
    expect(MATCHUP_COUNTS_AS_ANGLE).toBe(false);
    const leg: PickLeg = {
      id: "1-reb-7",
      gameId: "g",
      team: "T",
      opponent: "BOS",
      playerId: "1",
      playerName: "X",
      headshotUrl: "",
      market: "reb",
      line: 7,
      probability: 0.5,
      fairPrice: 2,
      takeAt: 2.05,
      tags: [],
      reasons: [
        {
          type: "matchup",
          text: "BOS rank #3 in allowing reb to F (avg. 12.1)",
        },
      ],
    };
    expect(buildLegAngles({ leg }).some((a) => a.kind === "MATCHUP")).toBe(false);
  });

});