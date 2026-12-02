import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { STARTER_REPLACED_TAG } from "../lib/leg-rules/starter-replaced";
import {
  qualifiesPlaybookMainStructural,
  qualifiesPlaybookMainStarterSlot,
} from "../lib/playbook-official-eligibility";

function benchLeg(tags: string[], minutes: number, reasons: PickLeg["reasons"]): PickLeg {
  return {
    id: "b1",
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: "p1",
    playerName: "Bench",
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.16,
    starter: false,
    starterEligible: false,
    projectedMinutes: minutes,
    tags,
    reasons,
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Sportsbet: 2.1 },
    bestPrice: 2.1,
    bestBookie: "Sportsbet",
  };
}

describe("qualifiesPlaybookMainStructural bench absence", () => {
  it("bench 30min with starter-replaced R1 is eligible", () => {
    const leg = benchLeg(
      [`${PLAYBOOK_TAG_PREFIX}R1`, STARTER_REPLACED_TAG],
      30,
      [{ type: "injury", text: "Starter out → minutes" }]
    );
    expect(qualifiesPlaybookMainStarterSlot(leg)).toBe(true);
    expect(qualifiesPlaybookMainStructural(leg)).toBe(true);
  });

  it("bench without absence angle is not eligible", () => {
    const leg = benchLeg(
      [`${PLAYBOOK_TAG_PREFIX}R7`],
      32,
      [{ type: "tracking", text: "Shot volume up" }]
    );
    expect(qualifiesPlaybookMainStarterSlot(leg)).toBe(false);
    expect(qualifiesPlaybookMainStructural(leg)).toBe(false);
  });
});