import { describe, expect, it } from "vitest";
import {
  formatFastInjuryAlertBody,
  injuryChangeIsAlertWorthy,
} from "../lib/fast-injury-alert-copy";
import type { InjuryEntry } from "../lib/types";
import type { ContingentPlay } from "../lib/contingent-if-sits";

const inj = (over: Partial<InjuryEntry>): InjuryEntry => ({
  playerId: "p1",
  playerName: "Giannis Antetokounmpo",
  teamId: "t1",
  teamName: "Bucks",
  gameId: "g1",
  status: "Doubtful",
  source: "NBA",
  updatedAt: "2026-12-08T10:00:00.000Z",
  reportTime: "2026-12-07T23:30:00.000Z",
  teammateEffects: [
    { playerId: "bam", playerName: "Bam Adebayo", stat: "usage", delta: 2 },
  ],
  ...over,
});

describe("injuryChangeIsAlertWorthy", () => {
  it("flags Q to D", () => {
    expect(injuryChangeIsAlertWorthy("Questionable", "Doubtful")).toBe(true);
  });
});

describe("formatFastInjuryAlertBody", () => {
  it("matches example shape", () => {
    const contingent: ContingentPlay[] = [
      {
        playerId: "bam",
        playerName: "Bam Adebayo",
        market: "td",
        line: 0,
        price: 81,
        blendedProbability: 0.035,
        blendedFair: 28,
        edgePct: 189,
        valueFlag: true,
      },
    ];
    const body = formatFastInjuryAlertBody({
      change: { injury: inj({ status: "Doubtful" }), previousStatus: "Questionable" },
      now: new Date("2026-12-08T10:01:00.000Z"),
      contingent,
      cardAffected: true,
    });
    expect(body).toContain("Antetokounmpo → DOUBTFUL");
    expect(body).toContain("Beneficiaries:");
    expect(body).toContain("Contingent plays:");
    expect(body).toContain("Card affected");
  });
});