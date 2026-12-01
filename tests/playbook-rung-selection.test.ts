import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  PLAYBOOK_MIN_RUNG_PRICE,
  selectPlaybookRungs,
  qualifiesPlaybookRungPrice,
} from "../lib/playbook/rung-selection";
import { applyPlaybookToPicks } from "../lib/playbook/apply";

function leg(
  id: string,
  line: number,
  market: PickLeg["market"],
  price: number,
  playerId = "p1"
): PickLeg {
  return {
    id,
    gameId: "g1",
    team: "Team A",
    opponent: "Team B",
    playerId,
    playerName: "Test Player",
    headshotUrl: "",
    market,
    line,
    probability: 0.55,
    fairPrice: 1.7,
    takeAt: 1.7,
    tags: [],
    reasons: [{ type: "injury", text: "Teammate out — usage up" }],
    bestPrice: price,
    bestBookie: "TAB",
    bookiePrices: { TAB: price, Ladbrokes: price - 0.05 },
    reasonLine: "Star out → shot to teammates",
  };
}

describe("playbook rung selection ($1.50+)", () => {
  it("selects shortest qualifying line as first rung per player-stat-situation", () => {
    const picks = [
      leg("p1-pts-15", 15, "pts", 1.25),
      leg("p1-pts-20", 20, "pts", 1.85),
      leg("p1-pts-25", 25, "pts", 2.4),
    ];
    applyPlaybookToPicks({
      picks,
      injuries: [{ playerId: "out", playerName: "Star", teamName: "Team A", status: "Out" }],
      logsByPlayer: new Map(),
      slate: [{ gameId: "g1", homeTeam: "Team A", awayTeam: "Team B", homeTeamId: "1", awayTeamId: "2" }],
    });
    for (const p of picks) {
      if (!p.tags.some((t) => t.startsWith("playbook:"))) {
        p.tags.push("playbook:R3");
      }
    }
    const sel = selectPlaybookRungs({ picks });
    expect(sel.firstRungLegIds).toEqual(new Set(["p1-pts-20"]));
    expect(sel.allQualifyingLegIds).toEqual(new Set(["p1-pts-20", "p1-pts-25"]));
    expect(sel.noQualifyingRungGroups).toBe(0);
  });

  it("counts groups with no rung at or above minimum price", () => {
    const picks = [leg("p1-reb-5", 5, "reb", 1.35)];
    picks[0]!.tags = ["playbook:R2"];
    const sel = selectPlaybookRungs({ picks });
    expect(sel.firstRungLegIds.size).toBe(0);
    expect(sel.noQualifyingRungGroups).toBe(1);
  });

  it("enforces PLAYBOOK_MIN_RUNG_PRICE", () => {
    expect(PLAYBOOK_MIN_RUNG_PRICE).toBe(1.5);
    expect(qualifiesPlaybookRungPrice(1.49)).toBe(false);
    expect(qualifiesPlaybookRungPrice(1.5)).toBe(true);
  });
});