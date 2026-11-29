import { describe, expect, it, vi } from "vitest";
import {
  NOT_ON_OFFICIAL_REPORT_FLAG,
  mergeOfficialInjuries,
} from "../scripts/espn-parse";
import { parsePdfInjuries, normalizePdfInjuryText } from "../scripts/fetch/nba-pdf";
import { impliedPointsReasonPhrase } from "../lib/implied-team-total-reason";
import type { SlateGame, InjuryEntry } from "../lib/types";
import {
  applyScoreboardsToTeamPpgCache,
  emptyTeamPpgCache,
  teamPpgFromRow,
} from "../lib/team-season-ppg";
import { injuryStaleAlert } from "../lib/injury-stale-alert";
import { MAX_SLEEP_MS } from "../lib/evening-wait";

const orlandoGame: SlateGame = {
  id: "g-orl",
  startTime: "2026-11-30T20:30:00.000Z",
  startTimeSydney: "7:30 am",
  homeTeam: "Orlando Magic",
  awayTeam: "Detroit Pistons",
  homeTeamId: "19",
  awayTeamId: "8",
  consensusTotal: 194,
  consensusSpread: -8,
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

describe("prod-fix pipeline injuries 2026-11-30", () => {
  it("hang cap is 30 minutes", () => {
    expect(MAX_SLEEP_MS).toBe(30 * 60 * 1000);
  });

  it("team total uses team PPG — Orlando implied 101 vs avg 110 → (−9 on avg)", () => {
    const r = impliedPointsReasonPhrase("Orlando Magic", orlandoGame, 110, true);
    expect(r?.text).toMatch(/101/);
    expect(r?.text).toContain("(-9 on avg)");
  });

  it("hides absurd delta when team PPG source is wrong", () => {
    const log = vi.fn();
    const r = impliedPointsReasonPhrase("Orlando Magic", orlandoGame, 25, true, log);
    expect(r).toBeNull();
    expect(log).toHaveBeenCalled();
  });

  it("parses Banchero across PDF page-break glue", () => {
    const raw = "Banch\nero,PaoloOutInjury/Illness\nPorter Jr.,KevinOutInjury";
    const rows = parsePdfInjuries(normalizePdfInjuryText(raw));
    expect(rows.map((r) => r.name)).toContain("Paolo Banchero");
    expect(rows.find((r) => r.name === "Paolo Banchero")?.status).toBe("Out");
  });

  it("official report wins over ESPN for listed players", () => {
    const espn: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "Paolo Banchero",
        teamId: "19",
        teamName: "Orlando Magic",
        gameId: "g-orl",
        status: "Questionable",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
    ];
    const slateByTeam = new Map([["19", "g-orl"]]);
    const lookup = new Map([
      ["paolo banchero", { teamId: "19", teamName: "Orlando Magic", playerId: "1" }],
    ]);
    const merged = mergeOfficialInjuries(
      espn,
      [
        {
          name: "Paolo Banchero",
          status: "Out",
          updatedAt: "2026-11-30T20:00:00.000Z",
          reportTime: "2026-11-30T20:00:00.000Z",
        },
      ],
      slateByTeam,
      lookup,
      { officialParsedOk: true }
    );
    expect(merged[0]?.status).toBe("Out");
    expect(merged[0]?.source).toBe("NBA Official");
  });

  it("ESPN Out missing from official stays Out with admin flag", () => {
    const espn: InjuryEntry[] = [
      {
        playerId: "2",
        playerName: "Kevin Porter Jr.",
        teamId: "19",
        teamName: "Orlando Magic",
        gameId: "g-orl",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
    ];
    const merged = mergeOfficialInjuries(
      espn,
      [
        {
          name: "Paolo Banchero",
          status: "Out",
          updatedAt: "2026-11-30T20:00:00.000Z",
        },
      ],
      new Map([["19", "g-orl"]]),
      new Map([
        ["paolo banchero", { teamId: "19", teamName: "Orlando Magic", playerId: "1" }],
        ["kevin porter jr.", { teamId: "19", teamName: "Orlando Magic", playerId: "2" }],
      ]),
      { officialParsedOk: true }
    );
    const kpj = merged.find((r) => r.playerName.includes("Porter"));
    expect(kpj?.status).toBe("Out");
    expect(kpj?.adminFlags).toContain(NOT_ON_OFFICIAL_REPORT_FLAG);
  });

  it("team PPG cache requires at least 5 games", () => {
    expect(teamPpgFromRow({ pointsFor: 500, games: 4 })).toBeUndefined();
    expect(teamPpgFromRow({ pointsFor: 505, games: 5 })).toBeCloseTo(101, 5);
  });

  it("stale injury alert when JSON older than 45m and tip within 24h", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    const injuries: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "P",
        teamId: "19",
        teamName: "Orlando Magic",
        gameId: "g-orl",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-30T10:50:00.000Z",
      },
    ];
    const alert = injuryStaleAlert(injuries, [orlandoGame], now);
    expect(alert.stale).toBe(true);
    expect(alert.message).toMatch(/older than 45/i);
  });
});