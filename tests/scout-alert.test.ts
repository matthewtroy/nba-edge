import { describe, expect, it } from "vitest";
import {
  formatScoutAlertBody,
  scoutAlertCandidates,
  scoutAlertRunId,
} from "../lib/scout-alert";
import type { PickLeg } from "../lib/types";

const baseLeg: PickLeg = {
  id: "l1",
  playerId: "p1",
  playerName: "Test Player",
  team: "LAL",
  gameId: "g1",
  market: "pts",
  line: 20,
  fairPrice: 2,
  takeAt: 2.16,
  probability: 0.5,
  bestPrice: 2.6,
  bookiePrices: { sportsbet: 2.6 },
  bookie: "sportsbet",
  starterEligible: true,
  reasons: [],
};

describe("scout early-value alerts", () => {
  it("fires when qualifying edge, not when unchanged", () => {
    const first = scoutAlertCandidates([baseLeg], [], new Map());
    expect(first.length).toBe(1);
    const prior = new Map([
      [
        "l1",
        {
          price: 2.6,
          edgePct: (2.6 - 2.16) / 2.16,
          angleKey: "p1|pts|20|",
        },
      ],
    ]);
    const second = scoutAlertCandidates([baseLeg], [], prior);
    expect(second.length).toBe(0);
  });

  it("once per leg per day run id", () => {
    expect(scoutAlertRunId("l1", "2026-12-01")).toBe("2026-12-01:l1");
    expect(formatScoutAlertBody({ ...baseLeg, price: 2.6, fairPrice: 2.16, edgePct: 0.2, reason: "edge_new_angle", legId: "l1", playerName: "Test Player", market: "pts", line: 20 })).toMatch(/Test Player/);
  });
});