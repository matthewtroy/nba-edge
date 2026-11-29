import { describe, expect, it } from "vitest";
import { impliedPointsReasonPhrase } from "../lib/implied-team-total-reason";
import type { SlateGame } from "../lib/types";

const game: SlateGame = {
  id: "g1",
  startTime: "2026-12-01T00:00:00Z",
  startTimeSydney: "",
  homeTeam: "Spurs",
  awayTeam: "Wolves",
  homeTeamId: "1",
  awayTeamId: "2",
  consensusTotal: 228,
  consensusSpread: -5,
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

describe("implied team total reason", () => {
  it("adds context when implied exceeds team season avg by ≥3", () => {
    const r = impliedPointsReasonPhrase("Spurs", game, 105, true);
    expect(r?.text).toContain("Spurs projected");
    expect(r?.text).toContain("+");
  });

  it("skips small gap", () => {
    expect(impliedPointsReasonPhrase("Spurs", game, 115, true)).toBeNull();
  });

  it("skips when fewer than 5 team games (undefined ppg)", () => {
    expect(impliedPointsReasonPhrase("Spurs", game, undefined, true)).toBeNull();
  });
});