import { describe, expect, it } from "vitest";
import {
  gamesInClvRecheckWindow,
  legsForClvRecheckGame,
  officialLegIdsFromMultis,
} from "../lib/clv-pretip-recheck";
import type { PickLeg, SlateGame } from "../lib/types";

describe("CLV pre-tip re-check", () => {
  it("selects games tipping in 45–75 minutes", () => {
    const now = new Date("2026-11-30T09:00:00.000Z");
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
    const early = new Date("2026-11-30T08:00:00.000Z");
    expect(gamesInClvRecheckWindow(games, early)).toHaveLength(0);
  });

  it("collects official multi leg ids", () => {
    expect(
      officialLegIdsFromMultis([{ legs: ["a", "b"], type: "mainPlay" } as never])
    ).toEqual(new Set(["a", "b"]));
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