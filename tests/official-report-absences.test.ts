import { describe, expect, it } from "vitest";
import { clearInjuriesAbsentFromOfficialReport } from "../lib/official-report-absences";
import type { InjuryEntry, SlateGame } from "../lib/types";

const slate: SlateGame[] = [
  {
    id: "g1",
    startTime: "2026-12-08T23:00:00.000Z",
    homeTeam: "Milwaukee Bucks",
    awayTeam: "Washington Wizards",
    homeTeamId: "15",
    awayTeamId: "27",
    status: "scheduled",
  },
];

function inj(
  name: string,
  playerId: string,
  teamId: string,
  status: InjuryEntry["status"]
): InjuryEntry {
  return {
    playerId,
    playerName: name,
    teamId,
    teamName: teamId === "15" ? "Milwaukee Bucks" : "Golden State Warriors",
    gameId: "g1",
    status,
    source: "ESPN",
    updatedAt: "2026-12-08T00:00:00.000Z",
  };
}

describe("official report absences", () => {
  it("marks Giannis Out when listed on official PDF", () => {
    const rows = clearInjuriesAbsentFromOfficialReport({
      injuries: [inj("Giannis Antetokounmpo", "3032977", "15", "Out")],
      officialNormalizedNames: new Set(["giannis antetokounmpo"]),
      slate,
      reportTime: "2026-12-08T23:00:00.000Z",
      officialParsedOk: true,
    });
    expect(rows[0]!.status).toBe("Out");
  });

  it("Curry scenario: ESPN Q absent from official → Available", () => {
    const rows = clearInjuriesAbsentFromOfficialReport({
      injuries: [inj("Stephen Curry", "201939", "9", "Questionable")],
      officialNormalizedNames: new Set(["giannis antetokounmpo"]),
      slate: [
        {
          id: "g2",
          startTime: "2026-12-08T03:00:00.000Z",
          homeTeam: "Golden State Warriors",
          awayTeam: "Chicago Bulls",
          homeTeamId: "9",
          awayTeamId: "4",
          status: "scheduled",
        },
      ],
      reportTime: "2026-12-08T10:00:00.000Z",
      officialParsedOk: true,
    });
    expect(rows[0]!.status).toBe("Available");
    expect(rows[0]!.source).toBe("NBA Official");
    expect(rows[0]!.reportTime).toBe("2026-12-08T10:00:00.000Z");
  });
});