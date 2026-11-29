import { describe, expect, it } from "vitest";
import {
  gamesInClvRecheckWindow,
  officialLegIdsFromMultis,
} from "../lib/clv-pretip-recheck";
import type { SlateGame } from "../lib/types";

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
});