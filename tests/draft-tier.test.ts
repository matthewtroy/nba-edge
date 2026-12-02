import { describe, expect, it } from "vitest";
import type { PickLeg, MultiBet } from "../lib/types";
import { attachDraftTiersToMultis, attachDraftTiersToPicks, draftLegTier } from "../lib/draft-tier";
import { classifyLegTier } from "../lib/leg-tier";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function leg(over: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "test",
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "p1",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 10,
    probability: 0.62,
    modelProbability: 0.62,
    fairPrice: 1.45,
    takeAt: 1.57,
    tags: [],
    reasons: [],
    recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    ...over,
  };
}

describe("draft tier attach", () => {
  it("tiers draft legs without bookie price using take-at", () => {
    const unpriced = leg({
      id: "u1",
      tags: [`${PLAYBOOK_TAG_PREFIX}R7`, "playbook:absence:NEW"],
      signals: { context: { angleStrength: "50" } },
      bookiePrices: {},
      bestPrice: undefined,
      bestBookie: undefined,
      fairPrice: 2.04,
      takeAt: 2.2,
      modelProbability: 0.5,
      probability: 0.5,
    });
    const tier = draftLegTier(unpriced);
    expect(tier).not.toBe("none");
    const evClass = classifyLegTier(unpriced, undefined);
    expect(evClass).toBe(tier);
    const [stamped] = attachDraftTiersToPicks([unpriced]);
    expect(stamped.legTier).toBe(tier);
  });

  it("stamps cardTier on draft Q1 multi", () => {
    const legs = [
      leg({
        id: "q1a",
        tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
        signals: { context: { angleStrength: "45" } },
        market: "q1reb",
        line: 2,
        takeAt: 2.12,
        fairPrice: 1.96,
        modelProbability: 0.5,
        probability: 0.5,
      }),
      leg({
        id: "q1b",
        gameId: "g2",
        tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
        signals: { context: { angleStrength: "45" } },
        market: "q1reb",
        line: 2,
        takeAt: 2.1,
        fairPrice: 1.94,
        modelProbability: 0.5,
        probability: 0.5,
      }),
      leg({
        id: "q1c",
        gameId: "g3",
        tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
        signals: { context: { angleStrength: "45" } },
        market: "q1reb",
        line: 2,
        takeAt: 2.08,
        fairPrice: 1.92,
        modelProbability: 0.5,
        probability: 0.5,
      }),
    ];
    const stamped = attachDraftTiersToPicks(legs);
    const picksById = new Map(stamped.map((p) => [p.id, p]));
    const multi: MultiBet = {
      type: "q1Multi",
      label: "Q1 Multi",
      legs: stamped.map((p) => p.id),
      combinedProbability: 0.3,
      combinedFairPrice: 3.3,
      combinedTakeAt: 3.57,
    };
    const [withCard] = attachDraftTiersToMultis([multi], picksById);
    expect(withCard.cardTier).toBeTruthy();
  });
});