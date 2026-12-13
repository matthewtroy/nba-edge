import { describe, expect, it } from "vitest";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { PickLeg } from "../lib/types";
import {
  legPassesNearLineCardRungLimit,
  rungDistanceFromMainLine,
} from "../lib/playbook/near-line-card-rung-limits";
import { buildCatalogMarketIndex } from "../lib/catalog-index";

function leg(
  over: Partial<PickLeg> & Pick<PickLeg, "id" | "playerId" | "playerName" | "line">
): PickLeg {
  const market = over.market ?? "pts";
  return {
    opponent: "Opp",
    gameId: over.gameId ?? "g1",
    team: over.team ?? "Test Team",
    headshotUrl: "",
    market,
    probability: 0.45,
    fairPrice: 2.2,
    takeAt: 2.35,
    reasons: [],
    starter: true,
    starterEligible: true,
    projectedMinutes: 32,
    bookiePrices: { Sportsbet: 1.88 },
    bestBookie: "Sportsbet",
    bestPrice: 1.88,
    tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
    ...over,
  };
}

describe("near-line card rung limits", () => {
  it("anchors distance 0 at main-line price nearest $1.90", () => {
    const catalog = [
      leg({ id: "p-pts-18", playerId: "p", playerName: "Anchor", line: 18, bookiePrices: { Sportsbet: 1.55 } }),
      leg({ id: "p-pts-22", playerId: "p", playerName: "Anchor", line: 22, bookiePrices: { Sportsbet: 1.92 } }),
      leg({ id: "p-pts-28", playerId: "p", playerName: "Anchor", line: 28, bookiePrices: { Sportsbet: 3.2 } }),
    ];
    const idx = buildCatalogMarketIndex(catalog);
    expect(rungDistanceFromMainLine(catalog[1]!, "Sportsbet", catalog, idx)).toBe(0);
    expect(rungDistanceFromMainLine(catalog[2]!, "Sportsbet", catalog, idx)).toBe(1);
  });

  it("rejects +3 on Main Play but allows deep rung for Longshot when edge is high", () => {
    const deep = leg({
      id: "hero-pts-34",
      playerId: "hero",
      playerName: "Hero",
      line: 34,
      fairPrice: 3.1,
      bookiePrices: { Sportsbet: 5.5 },
      bestPrice: 5.5,
    });
    const catalog = [
      leg({ id: "hero-pts-24", playerId: "hero", playerName: "Hero", line: 24, bookiePrices: { Sportsbet: 1.9 }, bestPrice: 1.9 }),
      leg({ id: "hero-pts-28", playerId: "hero", playerName: "Hero", line: 28, bookiePrices: { Sportsbet: 2.35 }, bestPrice: 2.35 }),
      leg({ id: "hero-pts-31", playerId: "hero", playerName: "Hero", line: 31, bookiePrices: { Sportsbet: 3.1 }, bestPrice: 3.1 }),
      deep,
    ];
    const index = buildCatalogMarketIndex(catalog);
    expect(rungDistanceFromMainLine(deep, "Sportsbet", catalog, index)).toBe(3);
    expect(legPassesNearLineCardRungLimit(deep, "mainPlayDoubleUp", "Sportsbet", catalog, index)).toBe(false);
    expect(legPassesNearLineCardRungLimit(deep, "longshotPerGameSgm", "Sportsbet", catalog, index)).toBe(true);
  });
});
