import { describe, expect, it } from "vitest";
import { aggregateClosingLine } from "../lib/clv-aggregate";
import type { ClvLegRecord } from "../lib/clv-store";
import type { PickLeg } from "../lib/types";

describe("CLV aggregate slices", () => {
  it("summarizes value-tagged legs", () => {
    const legs: Record<string, ClvLegRecord> = {
      v: {
        legId: "v",
        gameId: "g",
        slateDate: "d",
        publishedPrice: 2,
        publishedBookie: "bet365",
        closingPrice: 1.8,
        tags: ["Value"],
      },
      h: {
        legId: "h",
        gameId: "g",
        slateDate: "d",
        publishedPrice: 2,
        publishedBookie: "bet365",
        closingPrice: 2.1,
        tags: ["High probability"],
      },
    };
    const map = new Map<string, PickLeg>([
      [
        "v",
        {
          id: "v",
          gameId: "g",
          team: "",
          opponent: "",
          playerId: "",
          playerName: "",
          headshotUrl: "",
          market: "pts",
          line: 10,
          probability: 0.5,
          fairPrice: 2,
          takeAt: 1.01,
          tags: [],
          reasons: [],
        },
      ],
    ]);
    const out = aggregateClosingLine(legs, map, []);
    expect(out.valueLegs?.legs).toBe(1);
    expect(out.valueLegs?.beatClosePct).toBe(1);
    expect(out.highProbability?.beatClosePct).toBe(0);
  });
});