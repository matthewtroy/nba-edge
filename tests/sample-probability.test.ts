import { describe, expect, it } from "vitest";
import { buildLegsForPlayer } from "../lib/pricing";
import { probNbOver } from "../lib/distributions";
import { AST_DISPERSION } from "../lib/distributions";
import { shrinkSampleProbability } from "../lib/sample-probability";
import type { PlayerGameLog } from "../lib/types";

function nurkicLogs(): PlayerGameLog[] {
  return [1, 2, 3].map((i) => ({
    gameId: `n${i}`,
    date: `2026-11-2${i}`,
    minutes: 32,
    pts: 12,
    reb: 8,
    ast: 11,
    threes: 0,
    fga: 9,
    started: true,
    source: "espn",
    teamId: "26",
  }));
}

describe("small-sample probability shrink", () => {
  it("shrinks a 3-game 11-assist sample for 7+ into 65–75%", () => {
    const sample = probNbOver(11, AST_DISPERSION, 7);
    const prior = probNbOver(7, AST_DISPERSION, 7);
    const shrunk = shrinkSampleProbability(sample, prior, 3);
    expect(shrunk).toBeGreaterThanOrEqual(0.65);
    expect(shrunk).toBeLessThanOrEqual(0.75);
  });

  it("builds the 7+ assist rung at Neds $1.87 and never prices above 92%", () => {
    const logs = nurkicLogs();
    const legs = buildLegsForPlayer({
      gameId: "g",
      team: "Jazz",
      opponent: "Blazers",
      playerId: "3102530",
      playerName: "Jusuf Nurkic",
      headshotUrl: "",
      playerPosition: "C",
      stats: { pts: 12, reb: 8, ast: 11, threes: 0.4, minutes: 32 },
      logs,
      reasons: [],
      tags: [],
      flags: {},
      bestOdds: new Map([["jusuf nurkic|ast|7", { price: 1.87, bookie: "Neds" }]]),
    });
    const rung = legs.find((l) => l.market === "ast" && l.line === 7);
    expect(rung).toBeTruthy();
    expect(rung!.bestPrice).toBe(1.87);
    expect(rung!.bestBookie).toBe("Neds");
    expect(rung!.modelProbability).toBeGreaterThanOrEqual(0.65);
    expect(rung!.modelProbability).toBeLessThanOrEqual(0.75);
    for (const leg of legs) {
      expect(leg.probability).toBeLessThanOrEqual(0.92);
      expect(leg.modelProbability).toBeLessThanOrEqual(0.92);
    }
  });

  it("caps a near-certain rung at 92% instead of dropping it", () => {
    const logs: PlayerGameLog[] = Array.from({ length: 12 }, (_, i) => ({
      gameId: `h${i}`,
      date: `2026-11-${String(10 + i).padStart(2, "0")}`,
      minutes: 34,
      pts: 40,
      reb: 4,
      ast: 4,
      threes: 3,
      source: "espn",
      teamId: "1",
    }));
    const legs = buildLegsForPlayer({
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "High Scorer",
      headshotUrl: "",
      playerPosition: "SG",
      stats: { pts: 40, reb: 4, ast: 4, threes: 3, minutes: 34 },
      logs,
      reasons: [],
      tags: [],
      flags: {},
      bestOdds: new Map([["high scorer|pts|5", { price: 1.2, bookie: "Neds" }]]),
    });
    const rung = legs.find((l) => l.market === "pts" && l.line === 5);
    expect(rung).toBeTruthy();
    expect(rung!.probability).toBeLessThanOrEqual(0.92);
    expect(rung!.probability).toBeGreaterThan(0.8);
  });
});
