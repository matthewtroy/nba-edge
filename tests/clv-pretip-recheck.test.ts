import { describe, expect, it } from "vitest";
import {
  gamesInClvFinalWindow,
  gamesInClvRecheckWindow,
  legsForClvRecheckGame,
  officialLegIdsFromMultis,
  trackedClvLegsForGame,
  PRE_TIP_FINAL_MAX_MS,
  PRE_TIP_FINAL_MIN_MS,
} from "../lib/clv-pretip-recheck";
import { gameClvPassDone, markGameClvRechecked, emptySweepState } from "../lib/sweep-state";
import type { PickLeg, SlateGame } from "../lib/types";

describe("CLV pre-tip re-check", () => {
  it("selects games tipping in 40–80 minutes", () => {
    const now = new Date("2026-11-30T09:10:00.000Z");
    const tip = new Date("2026-11-30T10:00:00.000Z").toISOString();
    const games: SlateGame[] = [
      {
        id: "a",
        startTime: tip,
        startTimeSydney: "",
        homeTeam: "H",
        awayTeam: "A",
        homeTeamId: "1",
        awayTeamId: "2",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    expect(gamesInClvRecheckWindow(games, now)).toHaveLength(1);
    const tooEarly = new Date("2026-11-30T07:00:00.000Z");
    expect(gamesInClvRecheckWindow(games, tooEarly)).toHaveLength(0);
    const tooLate = new Date("2026-11-30T09:25:00.000Z");
    expect(gamesInClvRecheckWindow(games, tooLate)).toHaveLength(0);
  });

  it("selects games tipping in 0–25 minutes for final close", () => {
    const tip = new Date("2026-11-30T10:00:00.000Z").toISOString();
    const games: SlateGame[] = [
      {
        id: "a",
        startTime: tip,
        startTimeSydney: "",
        homeTeam: "H",
        awayTeam: "A",
        homeTeamId: "1",
        awayTeamId: "2",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    const at3m = new Date(Date.parse(tip) - 3 * 60 * 1000);
    const at24m = new Date(Date.parse(tip) - 24 * 60 * 1000);
    expect(PRE_TIP_FINAL_MIN_MS).toBe(0);
    expect(PRE_TIP_FINAL_MAX_MS).toBe(25 * 60 * 1000);
    expect(gamesInClvFinalWindow(games, at3m)).toHaveLength(1);
    expect(gamesInClvFinalWindow(games, at24m)).toHaveLength(1);
    const at30m = new Date(Date.parse(tip) - 30 * 60 * 1000);
    expect(gamesInClvFinalWindow(games, at30m)).toHaveLength(0);
  });

  it("tracks early and final passes separately", () => {
    const state = emptySweepState(new Date());
    const at = new Date("2026-11-30T09:00:00.000Z");
    markGameClvRechecked(state, "g1", at, 1, "early");
    expect(gameClvPassDone(state, "g1", "early")).toBe(true);
    expect(gameClvPassDone(state, "g1", "final")).toBe(false);
    markGameClvRechecked(state, "g1", at, 1, "final");
    expect(gameClvPassDone(state, "g1", "final")).toBe(true);
  });

  it("collects official multi leg ids", () => {
    expect(
      officialLegIdsFromMultis([{ legs: ["a", "b"], type: "mainPlay" } as never])
    ).toEqual(new Set(["a", "b"]));
  });

  it("filters to tracked clv store leg ids when set", () => {
    const legs = [{ id: "a" }, { id: "b" }] as PickLeg[];
    expect(trackedClvLegsForGame(legs, new Set(["b"])).map((l) => l.id)).toEqual(["b"]);
    expect(trackedClvLegsForGame(legs, new Set()).map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("uses all priced picks per game for recheck markets", () => {
    const priced: PickLeg = {
      id: "priced-only",
      gameId: "g1",
      team: "T",
      opponent: "O",
      playerId: "1",
      playerName: "P",
      headshotUrl: "",
      market: "reb",
      line: 8,
      probability: 0.4,
      fairPrice: 2.2,
      takeAt: 1.02,
      bestPrice: 2.5,
      tags: [],
      reasons: [],
    };
    const map = new Map([[priced.id, priced]]);
    const legs = legsForClvRecheckGame({}, map, "g1");
    expect(legs.map((l) => l.id)).toEqual(["priced-only"]);
  });
});