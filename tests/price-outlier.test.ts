import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { priceOutlierAdminNote } from "../lib/price-outlier";
import { freezeLegTier } from "../lib/leg-tier";

function baseLeg(overrides: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "p-pts-10",
    gameId: "g",
    team: "T",
    opponent: "O",
    playerId: "p",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 10,
    probability: 0.65,
    fairPrice: 1.54,
    takeAt: 1.66,
    tags: [],
    reasons: [],
    ...overrides,
  };
}

describe("price outlier admin note", () => {
  it("emits note at 1.25x median but does not change p or tier", () => {
    const before = baseLeg({
      probability: 0.65,
      bestPrice: 2.1,
      bestBookie: "Sportsbet",
      bookiePrices: {
        Sportsbet: 2.1,
        TAB: 1.65,
        Ladbrokes: 1.6,
        Neds: 1.62,
      },
      oddsPulledAt: new Date(Date.now() - 90_000).toISOString(),
    });
    const note = priceOutlierAdminNote(before, "Sportsbet");
    expect(note).toMatch(/Best price: Sportsbet \$2\.10 vs typical \$1\.62/);

    const after = { ...before, adminNotes: note ? [note] : [] };
    expect(after.probability).toBe(before.probability);
    expect(freezeLegTier(before, "Sportsbet")).toBe(freezeLegTier(after, "Sportsbet"));
    expect(after.bestPrice).toBe(before.bestPrice);
  });

  it("skips when fewer than 3 bookies", () => {
    const leg = baseLeg({
      bookiePrices: { TAB: 1.8, Neds: 1.75 },
      bestBookie: "TAB",
    });
    expect(priceOutlierAdminNote(leg, "TAB")).toBeNull();
  });
});