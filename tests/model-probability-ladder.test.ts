import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  applyModelToLastTenSanityBand,
  enforceMonotonicModelProbabilities,
  fairLadderViolations,
  probabilityLadderViolations,
} from "../lib/model-probability-ladder";
import type { PlayerGameLog } from "../lib/types";
import { syncLegFairTakeAt } from "../lib/fair-price-sync";

function legsForPlayer(picks: PickLeg[], name: string): PickLeg[] {
  return picks.filter((p) => p.playerName === name);
}

describe("model probability ladder (overs)", () => {
  const nov30 = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "fixtures/best-sgm-nov30/picks.json"), "utf8")
  ) as PickLeg[];

  it("Saddiq Bey ladder is monotonic (no false violations)", () => {
    expect(probabilityLadderViolations(legsForPlayer(nov30, "Saddiq Bey"))).toEqual([]);
  });

  it("Jeremiah Fears ladder is monotonic (no false violations)", () => {
    expect(probabilityLadderViolations(legsForPlayer(nov30, "Jeremiah Fears"))).toEqual([]);
  });

  it("flags inverted rungs when higher line has higher P", () => {
    const bad: PickLeg[] = [
      {
        id: "1-pts-10",
        playerId: "1",
        playerName: "Test",
        gameId: "g",
        team: "T",
        opponent: "O",
        headshotUrl: "",
        market: "pts",
        line: 10,
        probability: 0.4,
        fairPrice: 2.5,
        takeAt: 2.7,
        tags: [],
        reasons: [],
      },
      {
        id: "1-pts-15",
        playerId: "1",
        playerName: "Test",
        gameId: "g",
        team: "T",
        opponent: "O",
        headshotUrl: "",
        market: "pts",
        line: 15,
        probability: 0.55,
        fairPrice: 1.8,
        takeAt: 1.9,
        tags: [],
        reasons: [],
      },
    ];
    const v = probabilityLadderViolations(bad);
    expect(v).toHaveLength(1);
    expect(v[0]!.lowerLine).toBe(10);
    expect(v[0]!.higherLine).toBe(15);
  });

  it("enforceMonotonicModelProbabilities repairs inverted rungs", () => {
    const bad: PickLeg[] = [
      {
        id: "1-pts-10",
        playerId: "1",
        playerName: "Test",
        gameId: "g",
        team: "T",
        opponent: "O",
        headshotUrl: "",
        market: "pts",
        line: 10,
        probability: 0.4,
        modelProbability: 0.4,
        fairPrice: 2.5,
        takeAt: 2.7,
        tags: [],
        reasons: [],
      },
      {
        id: "1-pts-15",
        playerId: "1",
        playerName: "Test",
        gameId: "g",
        team: "T",
        opponent: "O",
        headshotUrl: "",
        market: "pts",
        line: 15,
        probability: 0.55,
        modelProbability: 0.55,
        fairPrice: 1.8,
        takeAt: 1.9,
        tags: [],
        reasons: [],
      },
    ];
    enforceMonotonicModelProbabilities(bad);
    expect(probabilityLadderViolations(bad)).toEqual([]);
  });

  it("syncs fair upward when higher line had higher P then repaired", () => {
    const bad: PickLeg[] = [
      {
        id: "1-pts-10",
        playerId: "1",
        playerName: "Test",
        gameId: "g",
        team: "T",
        opponent: "O",
        headshotUrl: "",
        market: "pts",
        line: 10,
        probability: 0.65,
        modelProbability: 0.65,
        fairPrice: 1.54,
        takeAt: 1.66,
        tags: [],
        reasons: [],
      },
      {
        id: "1-pts-11",
        playerId: "1",
        playerName: "Test",
        gameId: "g",
        team: "T",
        opponent: "O",
        headshotUrl: "",
        market: "pts",
        line: 11,
        probability: 0.65,
        modelProbability: 0.65,
        fairPrice: 1.4,
        takeAt: 1.51,
        tags: [],
        reasons: [],
      },
    ];
    expect(fairLadderViolations(bad)).toHaveLength(1);
    enforceMonotonicModelProbabilities(bad, { syncFair: true });
    expect(fairLadderViolations(bad)).toEqual([]);
    expect(bad[1]!.fairPrice).toBe(1.54);
  });

  it("applyModelToLastTenSanityBand clamps hot model to L10 +20pp", () => {
    const logs: PlayerGameLog[] = Array.from({ length: 10 }, (_, i) => ({
      gameId: `g${i}`,
      date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      opponent: "X",
      minutes: 30,
      pts: i < 6 ? 8 : 2,
      reb: 4,
      ast: 2,
      threes: 1,
    }));
    const capped = applyModelToLastTenSanityBand(0.92, "pts", 3, logs).p;
    expect(capped).toBeLessThan(0.92);
    expect(capped).toBeLessThanOrEqual(0.6 + 0.2 + 1e-6);
  });

  it("applyModelToLastTenSanityBand floors cold reb model toward L10 -20pp", () => {
    const logs: PlayerGameLog[] = Array.from({ length: 10 }, (_, i) => ({
      gameId: `g${i}`,
      date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      opponent: "X",
      minutes: 30,
      pts: 12,
      reb: i < 6 ? 11 : 8,
      ast: 3,
      threes: 1,
    }));
    const floored = applyModelToLastTenSanityBand(0.08, "reb", 10, logs).p;
    expect(floored).toBeGreaterThan(0.08);
    expect(floored).toBeGreaterThanOrEqual(0.6 - 0.2 - 1e-6);
  });

  it("does not floor deep tails to 5% when L10 hit rate is 0", () => {
    const logs: PlayerGameLog[] = [37, 13, 27, 20, 27, 19, 22, 30, 21, 31].map(
      (pts, i) => ({
        gameId: `g${i}`,
        date: `2026-11-${String(i + 1).padStart(2, "0")}`,
        opponent: "X",
        minutes: 34,
        pts,
        reb: 3,
        ast: 7,
        threes: 2,
      })
    );
    const band = applyModelToLastTenSanityBand(0.02, "pts", 50, logs);
    expect(band.p).toBeLessThan(0.05);
    expect(band.p).toBe(0.02);
    expect(band.clampDriven).toBe(false);
  });

  it("syncLegFairTakeAt matches probability", () => {
    const leg: PickLeg = {
      id: "x",
      playerId: "1",
      playerName: "T",
      gameId: "g",
      team: "T",
      opponent: "O",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.5,
      fairPrice: 1,
      takeAt: 1,
      tags: [],
      reasons: [],
    };
    syncLegFairTakeAt(leg, 1.08);
    expect(leg.fairPrice).toBe(2);
    expect(leg.takeAt).toBe(2.16);
  });
});