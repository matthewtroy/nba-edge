import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { isNewAbsenceForBeneficiary } from "../lib/absence-baked";

function log(id: string, min: number): PlayerGameLog {
  return {
    gameId: id,
    date: "2026-11-01",
    minutes: min,
    pts: 10,
    reb: 5,
    ast: 2,
    threes: 0,
    source: "espn",
  };
}

describe("absence baked for beneficiary", () => {
  it("Edey is new absence for Coward when rarely co-active", () => {
    const coward = Array.from({ length: 10 }, (_, i) => log(`cg${i}`, 24));
    const edey = [log("cg0", 20), log("cg1", 22)];
    expect(isNewAbsenceForBeneficiary(edey, coward, 0.6)).toBe(true);
  });

  it("baked when absent played in most of beneficiary window", () => {
    const coward = Array.from({ length: 10 }, (_, i) => log(`g${i}`, 24));
    const edey = coward.map((g) => log(g.gameId, 20));
    expect(isNewAbsenceForBeneficiary(edey, coward, 0.6)).toBe(false);
  });
});