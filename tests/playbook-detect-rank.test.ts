import { describe, expect, it } from "vitest";
import { detectPlaybookSituations } from "../lib/playbook/detect";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";

function log(min: number, fga: number, gameId: string): PlayerGameLog {
  return {
    gameId,
    date: "2026-11-10",
    minutes: min,
    pts: 20,
    reb: 5,
    ast: 4,
    threes: 2,
    fga,
    fta: 2,
    source: "espn",
  };
}

describe("playbook detect — out player in shot rank", () => {
  it("fires R3 usage when top scorer is out without a pick leg", () => {
    const slate: SlateGame[] = [
      {
        id: "g1",
        homeTeam: "Team A",
        awayTeam: "Team B",
        homeTeamId: "1",
        awayTeamId: "2",
        startTime: "2026-11-19T00:00Z",
      },
    ];
    const injuries: InjuryEntry[] = [
      {
        playerId: "star",
        playerName: "Star Player",
        status: "Out",
        teamId: "1",
        teamName: "Team A",
      },
    ];
    const picks: PickLeg[] = [
      {
        id: "ben-pts-15",
        gameId: "g1",
        team: "Team A",
        opponent: "Team B",
        playerId: "ben",
        playerName: "Ben",
        headshotUrl: "",
        market: "pts",
        line: 15,
        probability: 0.5,
        fairPrice: 2,
        takeAt: 2.1,
        tags: [],
        reasons: [],
        bestPrice: 2.2,
        bestBookie: "TAB",
      },
    ];
    const logs = new Map<string, PlayerGameLog[]>([
      ["star", Array.from({ length: 8 }, (_, i) => log(34, 18, `g${i}`))],
      ["ben", Array.from({ length: 8 }, (_, i) => log(28, 8, `g${i + 10}`))],
    ]);
    const situations = detectPlaybookSituations({
      injuries,
      picks,
      logsByPlayer: logs,
      slate,
    });
    expect(situations.some((s) => s.play === "R3" && s.causePlayerIds.includes("star"))).toBe(true);
  });
});