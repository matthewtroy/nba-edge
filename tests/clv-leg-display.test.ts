import { describe, expect, it } from "vitest";
import { legLineMovement } from "../lib/clv-leg-display";
import type { ClvStoreFile } from "../lib/clv-store";
import type { PickLeg } from "../lib/types";

describe("CLV leg display", () => {
  it("compares shown bookie close to publish price at that bookie", () => {
    const leg: PickLeg = {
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
      takeAt: 1.01,
      bestPrice: 2.1,
      bestBookie: "bet365",
      bookiePrices: { bet365: 2.1, sportsbet: 2.05 },
      tags: [],
      reasons: [],
    };
    const store: ClvStoreFile = {
      version: 1,
      updatedAt: "",
      legs: {
        x: {
          legId: "x",
          gameId: "g",
          slateDate: "2026-11-30",
          publishedPrice: 2.1,
          publishedBookie: "bet365",
          closingPrice: 1.9,
        },
      },
    };
    const movement = legLineMovement(undefined, leg, store, { shownBookie: "bet365" });
    expect(movement?.label).toBe("$2.10 → $1.90");
    const other = legLineMovement(undefined, leg, store, { shownBookie: "sportsbet" });
    expect(other).toBeNull();
  });
});