import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  enforceMonotonicModelProbabilities,
  probabilityLadderViolations,
} from "../lib/model-probability-ladder";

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
});