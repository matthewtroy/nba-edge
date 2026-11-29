import { describe, expect, it } from "vitest";
import { legLineMovement } from "../lib/clv-leg-display";
import type { ClvStoreFile } from "../lib/clv-store";
import type { PickLeg } from "../lib/types";

/** Cross SGM rows hide badges in UI but still track closes in store. */
describe("CLV badge cross card", () => {
  it("still resolves movement for tracking when data exists", () => {
    const leg: PickLeg = {
      id: "cross-leg",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.45,
      fairPrice: 2,
      takeAt: 1.01,
      bestPrice: 2,
      tags: [],
      reasons: [],
    };
    const store: ClvStoreFile = {
      version: 1,
      updatedAt: "",
      legs: {
        "cross-leg": {
          legId: "cross-leg",
          gameId: "g",
          slateDate: "2026-11-30",
          publishedPrice: 2,
          publishedBookie: "bet365",
          closingPrice: 1.85,
          officialBet: true,
        },
      },
    };
    expect(legLineMovement(undefined, leg, store)?.tone).toBe("shortened");
  });
});