import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { bestLineBookieChip } from "../lib/best-line-bookie";
import { bookieShortDisplayName } from "../lib/bookie-display";

function leg(partial: Partial<PickLeg>): PickLeg {
  return {
    id: "x",
    gameId: "g",
    team: "T",
    opponent: "O",
    playerId: "p",
    playerName: "P",
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.1,
    tags: [],
    reasons: [],
    ...partial,
  };
}

describe("bestLineBookieChip", () => {
  it("picks highest price and short display name", () => {
    const chip = bestLineBookieChip(
      leg({
        bookiePrices: { SportsBet: 1.9, Ladbrokes: 2.05, "PointsBet (AU)": 2 },
      })
    );
    expect(chip?.bookie).toBe("Ladbrokes");
    expect(chip?.label).toBe("Ladbrokes");
    expect(chip?.price).toBe(2.05);
  });

  it("breaks ties on AU bookie order without +N suffix", () => {
    const chip = bestLineBookieChip(
      leg({
        bookiePrices: {
          Neds: 1.82,
          Ladbrokes: 1.82,
          PointsBet: 1.82,
          TAB: 1.8,
        },
      })
    );
    expect(chip?.label).toBe("Ladbrokes");
    expect(chip?.tieCount).toBe(2);
  });

  it("returns null when leg has no bookie prices", () => {
    expect(bestLineBookieChip(leg({ bookiePrices: undefined }))).toBeNull();
    expect(
      bestLineBookieChip(
        leg({
          market: "q1pts",
          fairPrice: 3,
          takeAt: 3.2,
          bookiePrices: {},
        })
      )
    ).toBeNull();
  });
});

describe("bookieShortDisplayName", () => {
  it("normalises feed spellings", () => {
    expect(bookieShortDisplayName("SportsBet")).toBe("Sportsbet");
    expect(bookieShortDisplayName("PointsBet (AU)")).toBe("PointsBet");
    expect(bookieShortDisplayName("Picklebet (AU)")).toBe("Picklebet");
    expect(bookieShortDisplayName("Dabble AU")).toBe("Dabble");
  });
});