import { describe, expect, it } from "vitest";
import { dedupeQ1Multis } from "../lib/multis-q1-dedupe";
import { buildMultis } from "../lib/multis";
import type { MultiBet, PickLeg } from "../lib/types";

function q1Leg(id: string, gameId: string, fair: number, scoreBoost = 0): PickLeg {
  const p = Math.min(0.78, 0.72 + scoreBoost);
  return {
    id,
    playerId: id,
    playerName: id,
    gameId,
    team: "A",
    opponent: "B",
    market: "q1pts",
    line: 5,
    probability: p,
    modelProbability: p,
    fairPrice: fair,
    takeAt: fair * 1.08,
    q1Last10HitRate: p,
    reasons: [],
    tags: [],
    starterEligible: true,
    projectedMinutes: 30,
    headshotUrl: "",
  };
}

describe("q1 multi dedupe", () => {
  it("buildMultis yields at most one q1Multi", () => {
    const picks: PickLeg[] = [
      q1Leg("a1", "g1", 1.35),
      q1Leg("b1", "g2", 1.35),
      q1Leg("c1", "g3", 1.35),
      q1Leg("d1", "g4", 1.35),
    ];
    const { bets } = buildMultis(picks, 3);
    expect(bets.filter((b) => b.type === "q1Multi").length).toBe(1);
  });

  it("dedupeQ1Multis keeps highest-ranked multi when duplicates persisted", () => {
    const picks = [q1Leg("strong", "g1", 1.35, 0.15), q1Leg("weak", "g2", 1.35, 0), q1Leg("mid", "g3", 1.35, 0.05)];
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const weakMulti: MultiBet = {
      type: "q1Multi",
      label: "Q1 Multi",
      legs: ["weak", "mid"],
      combinedProbability: 0.3,
      combinedFairPrice: 3.3,
      combinedTakeAt: 3.6,
    };
    const strongMulti: MultiBet = {
      type: "q1Multi",
      label: "Q1 Multi",
      legs: ["strong", "mid", "weak"],
      combinedProbability: 0.2,
      combinedFairPrice: 5,
      combinedTakeAt: 5.4,
    };
    const out = dedupeQ1Multis([weakMulti, strongMulti], picksById);
    expect(out.filter((b) => b.type === "q1Multi").length).toBe(1);
    expect(out[0]!.legs).toContain("strong");
  });
});