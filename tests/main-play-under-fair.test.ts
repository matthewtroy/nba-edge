import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import {
  qualifiesPlaybookMainLeg,
  qualifiesPlaybookOfficialLeg,
} from "../lib/playbook-official-eligibility";
import { builderLegMeetsCardPrice } from "../lib/builder-leg-eligibility";

function angleLeg(price: number, fair: number): PickLeg {
  return {
    id: "under",
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: "p1",
    playerName: "Angle",
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 1 / fair,
    fairPrice: fair,
    takeAt: fair,
    bestPrice: price,
    bestBookie: "PointsBet",
    bookiePrices: { PointsBet: price },
    tags: ["Value", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [{ type: "tracking", text: "Powell out: 23.0 pts in 4 games without him" }],
    reasonLine: "Powell out: 23.0 pts in 4 games without him",
    starter: true,
    starterEligible: true,
    recentTenVsLine: ["hit", "hit", "hit", "hit", "hit", "hit", "hit", "hit", "miss", "miss"],
  };
}

describe("Main Play price vs fair", () => {
  it("an angle leg 15% under fair is a Main Play leg and not a Double Up leg", () => {
    const fair = 2;
    const price = Math.round(fair * 0.85 * 100) / 100;
    const leg = angleLeg(price, fair);
    expect(price / fair - 1).toBeCloseTo(-0.15, 2);
    expect(builderLegMeetsCardPrice(leg, "PointsBet")).toBe(false);
    expect(qualifiesPlaybookMainLeg(leg, "PointsBet")).toBe(true);
    expect(qualifiesPlaybookOfficialLeg(leg, "PointsBet")).toBe(false);
  });
});
