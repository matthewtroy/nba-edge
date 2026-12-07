import { describe, expect, it } from "vitest";
import { detectPlaybookSituations } from "../lib/playbook/detect";
import { setAbsenceAngleEngineOverride } from "../lib/absence-angle-config";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";

function log(min: number, fga: number, gameId: string, date: string): PlayerGameLog {
  return {
    gameId,
    date,
    minutes: min,
    pts: Math.round(fga * 1.1),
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
    const withDates = ["2026-11-20", "2026-11-22", "2026-11-24", "2026-11-26"];
    const withoutDates = ["2026-11-21", "2026-11-23", "2026-11-25", "2026-11-27"];
    const logs = new Map<string, PlayerGameLog[]>([
      [
        "star",
        [
          ...withDates.map((date, i) => log(34, 18, `w${i}`, date)),
          ...["2026-11-14", "2026-11-16", "2026-11-18", "2026-11-19"].map((date, i) =>
            log(34, 18, `s${i}`, date)
          ),
        ],
      ],
      [
        "ben",
        [
          ...withDates.map((date, i) => log(28, 4, `w${i}`, date)),
          ...withoutDates.map((date, i) => log(28, 14, `u${i}`, date)),
        ],
      ],
    ]);
    const situations = detectPlaybookSituations({
      injuries,
      picks,
      logsByPlayer: logs,
      slate,
    });
    expect(situations.some((s) => s.play === "R3" && s.causePlayerIds.includes("star"))).toBe(true);
  });

  it("fires R7 opponent-front with absence engine on", () => {
    setAbsenceAngleEngineOverride(true);
    try {
      const slate: SlateGame[] = [
        {
          id: "g1",
          homeTeam: "Indiana Pacers",
          awayTeam: "Miami Heat",
          homeTeamId: "11",
          awayTeamId: "14",
          startTime: "2026-12-08T00:00Z",
          startTimeSydney: "11:00 am",
          homeB2B: false,
          awayB2B: false,
          status: "scheduled",
        },
      ];
      const injuries: InjuryEntry[] = [
        {
          playerId: "out-big",
          playerName: "Out Big",
          status: "Out",
          teamId: "14",
          teamName: "Miami Heat",
        },
        {
          playerId: "star",
          playerName: "Star Player",
          status: "Out",
          teamId: "11",
          teamName: "Indiana Pacers",
        },
      ];
      const picks: PickLeg[] = [
        {
          id: "ben-pts-15",
          gameId: "g1",
          team: "Indiana Pacers",
          opponent: "Miami Heat",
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
        {
          id: "ben-reb-8",
          gameId: "g1",
          team: "Indiana Pacers",
          opponent: "Miami Heat",
          playerId: "ben",
          playerName: "Ben",
          headshotUrl: "",
          market: "reb",
          line: 8,
          probability: 0.55,
          fairPrice: 1.9,
          takeAt: 2,
          tags: [],
          reasons: [],
          bestPrice: 2.1,
          bestBookie: "TAB",
        },
      ];
      const withDates = ["2026-11-20", "2026-11-22", "2026-11-24", "2026-11-26"];
      const withoutDates = ["2026-11-21", "2026-11-23", "2026-11-25", "2026-11-27"];
      const logs = new Map<string, PlayerGameLog[]>([
        [
          "out-big",
          withDates.map((date, i) => log(28, 18, `b${i}`, date)),
        ],
        [
          "star",
          [
            ...withDates.map((date, i) => log(34, 18, `w${i}`, date)),
            ...["2026-11-14", "2026-11-16", "2026-11-18", "2026-11-19"].map((date, i) =>
              log(34, 18, `s${i}`, date)
            ),
          ],
        ],
        [
          "ben",
          [
            ...withDates.map((date, i) => log(28, 4, `w${i}`, date)),
            ...withoutDates.map((date, i) => log(28, 14, `u${i}`, date)),
          ],
        ],
      ]);
      const situations = detectPlaybookSituations({
        injuries,
        picks,
        logsByPlayer: logs,
        slate,
      });
      expect(situations.some((s) => s.play === "R3" && s.causePlayerIds.includes("star"))).toBe(true);
      expect(situations.some((s) => s.play === "R7")).toBe(true);
    } finally {
      setAbsenceAngleEngineOverride(null);
    }
  });
});