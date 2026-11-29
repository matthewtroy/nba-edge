import { describe, expect, it } from "vitest";
import { emptyClvStore } from "../lib/clv-store";
import { seedClvStoreFromPicks, stampPickOpenPrices } from "../lib/clv-seed";
import type { PickLeg } from "../lib/types";

function leg(id: string): PickLeg {
  return {
    id,
    gameId: "g1",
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
    tags: ["Value"],
    reasons: [],
  };
}

describe("CLV seed", () => {
  it("stamps open prices once", () => {
    const picks = [leg("a")];
    expect(stampPickOpenPrices(picks)).toBe(true);
    expect(picks[0]!.openPrice).toBe(2.1);
    expect(stampPickOpenPrices(picks)).toBe(false);
  });

  it("seeds all priced legs with tags and official flag", () => {
    const now = new Date("2026-11-30T10:00:00.000Z");
    const store = emptyClvStore(now);
    seedClvStoreFromPicks(
      store,
      [leg("a"), leg("b")],
      [{ type: "mainPlay", legs: ["a"] } as never],
      "2026-11-30",
      now
    );
    expect(store.legs.a?.officialBet).toBe(true);
    expect(store.legs.b?.officialBet).toBe(false);
    expect(store.legs.a?.tags).toContain("Value");
  });
});