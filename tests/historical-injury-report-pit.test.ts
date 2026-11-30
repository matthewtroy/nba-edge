import { describe, expect, it } from "vitest";
import {
  pickOfficialReportAtOrBefore,
  injuriesFromOfficialReport,
} from "../lib/historical-injury-report-pit";
import { publishCutoffForSlate } from "../lib/historical-injury-backfill";
import type { SlateGame } from "../lib/types";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align";
import type { RostersFile } from "../lib/rosters-file";

describe("historical injury report PIT", () => {
  it("picks latest report at or before Sydney publish cutoff", () => {
    const slate = "2026-11-28";
    const cutoff = publishCutoffForSlate(slate);
    const picked = pickOfficialReportAtOrBefore(
      [
        {
          reportTime: "2026-11-26T12:00:00.000Z",
          url: "u1",
          players: [],
          fetchedAt: "",
          playersParsed: 0,
        },
        {
          reportTime: "2026-11-27T10:30:00.000Z",
          url: "u2",
          players: [],
          fetchedAt: "",
          playersParsed: 0,
        },
        {
          reportTime: "2026-11-28T11:00:00.000Z",
          url: "u3",
          players: [],
          fetchedAt: "",
          playersParsed: 0,
        },
      ],
      cutoff
    );
    expect(picked?.url).toBe("u2");
    expect(Date.parse(picked!.reportTime)).toBeLessThanOrEqual(Date.parse(cutoff));
  });

  it("aligns mis-assigned team on injury rows", () => {
    const games: SlateGame[] = [
      {
        id: "4019001",
        homeTeam: "New Orleans Pelicans",
        awayTeam: "Utah Jazz",
        homeTeamId: "3",
        awayTeamId: "26",
        spread: 0,
        startTime: "2026-11-28T02:00:00.000Z",
        startTimeSydney: "1pm",
        status: "scheduled",
      },
    ];
    const rosters: RostersFile = {
      updatedAt: "2026-11-28",
      players: [
        {
          playerId: "2490149",
          name: "CJ McCollum",
          teamId: "3",
          teamName: "New Orleans Pelicans",
          position: "G",
          status: "Active",
        },
      ],
    };
    const aligned = alignInjuryEntriesToSlateRoster(
      [
        {
          playerId: "2490149",
          playerName: "CJ McCollum",
          teamId: "1",
          teamName: "Atlanta Hawks",
          gameId: "401909330",
          status: "Out",
          source: "NBA Official",
          updatedAt: "2026-11-27T12:00:00.000Z",
        },
      ],
      games,
      rosters
    );
    expect(aligned[0]?.teamId).toBe("3");
    expect(aligned[0]?.gameId).toBe("4019001");
  });

  it("Questionable on report is not Out", () => {
    const games: SlateGame[] = [
      {
        id: "g1",
        homeTeam: "H",
        awayTeam: "A",
        homeTeamId: "1",
        awayTeamId: "2",
        spread: 0,
        startTime: "2026-11-28T00:00:00.000Z",
        startTimeSydney: "11am",
        status: "scheduled",
      },
    ];
    const rows = injuriesFromOfficialReport(
      "2026-11-28",
      "",
      {
        reportTime: "2026-11-27T12:00:00.000Z",
        url: "https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-27_07_45AM.pdf",
        players: [
          { name: "CJ McCollum", status: "Questionable" },
          { name: "Zion Williamson", status: "Out" },
        ],
        fetchedAt: "",
        playersParsed: 2,
      },
      games,
      null
    );
    const q = rows.find((r) => r.playerName.includes("McCollum"));
    const o = rows.find((r) => r.playerName.includes("Zion"));
    expect(q?.status).toBe("Questionable");
    expect(o?.status).toBe("Out");
  });
});