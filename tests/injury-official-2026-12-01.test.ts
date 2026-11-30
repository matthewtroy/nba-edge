import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pdf from "pdf-parse";
import { describe, expect, it } from "vitest";
import {
  NOT_ON_OFFICIAL_REPORT_FLAG,
  mergeOfficialInjuries,
} from "../scripts/espn-parse";
import {
  buildInjuryReportUrl,
  parsePdfInjuries,
  listCandidateSlotsForSlate,
} from "../scripts/fetch/nba-pdf";
import { injuryReportTimeFromPdfUrl } from "../lib/injury-report-time";
import {
  countRowsMatchedToSlate,
  mergeOfficialPdfIntoInjuries,
  officialReportUnappliedAdminLine,
  shouldWarnOfficialReportUnapplied,
  slateUsEtGameDates,
} from "../lib/official-injury-report";
import type { InjuryEntry, SlateGame } from "../lib/types";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_PDF = path.join(
  __dirname,
  "fixtures/injury-report/2026-11-30_04_45AM.pdf"
);
const PDF_URL =
  "https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-30_04_45AM.pdf";

/** Sydney 2026-12-01 slate — US game nights 11/30 and 12/01. */
const slate20261201: SlateGame[] = [
  {
    id: "401909400",
    startTime: "2026-12-01T00:30:00.000Z",
    startTimeSydney: "11:30 am",
    homeTeam: "Brooklyn Nets",
    awayTeam: "Oklahoma City Thunder",
    homeTeamId: "17",
    awayTeamId: "25",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
  {
    id: "401909401",
    startTime: "2026-11-30T23:00:00.000Z",
    startTimeSydney: "10:00 am",
    homeTeam: "Detroit Pistons",
    awayTeam: "Denver Nuggets",
    homeTeamId: "8",
    awayTeamId: "7",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
  {
    id: "401909402",
    startTime: "2026-12-01T03:00:00.000Z",
    startTimeSydney: "2:00 pm",
    homeTeam: "Sacramento Kings",
    awayTeam: "New Orleans Pelicans",
    homeTeamId: "23",
    awayTeamId: "3",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
  {
    id: "401909403",
    startTime: "2026-12-02T02:00:00.000Z",
    startTimeSydney: "1:00 pm",
    homeTeam: "Cleveland Cavaliers",
    awayTeam: "Indiana Pacers",
    homeTeamId: "5",
    awayTeamId: "11",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
];

const rosterLookup = new Map([
  ["chet holmgren", { teamId: "25", teamName: "Oklahoma City Thunder", playerId: "4433255" }],
  ["jalen williams", { teamId: "25", teamName: "Oklahoma City Thunder", playerId: "4593805" }],
  ["cade cunningham", { teamId: "8", teamName: "Detroit Pistons", playerId: "4432166" }],
  ["zion williamson", { teamId: "3", teamName: "New Orleans Pelicans", playerId: "4278067" }],
]);

function slateByTeam(games: SlateGame[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of games) {
    m.set(g.homeTeamId, g.id);
    m.set(g.awayTeamId, g.id);
  }
  return m;
}

describe("official injury PDF 2026-11-30 04:45 AM — slate 2026-12-01", () => {
  it("parses report time from _04_45AM filename", () => {
    const t = injuryReportTimeFromPdfUrl(PDF_URL);
    expect(t).toBeTruthy();
    expect(new Date(t!).getUTCHours()).toBeLessThanOrEqual(12);
  });

  it("uses slate US ET game dates for URL discovery slots", () => {
    const etDates = slateUsEtGameDates(slate20261201);
    expect(etDates).toContain("2026-11-30");
    expect(etDates).toContain("2026-12-01");
    const slots = listCandidateSlotsForSlate(
      new Date("2026-11-30T20:00:00.000Z"),
      etDates,
      48
    );
    expect(slots.some((s) => s.ymd === "2026-11-30")).toBe(true);
    expect(buildInjuryReportUrl("2026-11-30", 4, 45)).toContain("_04_45AM.pdf");
  });

  it("parses Holmgren and Jalen Williams from fixture PDF", async () => {
    expect(fs.existsSync(FIXTURE_PDF)).toBe(true);
    const buf = fs.readFileSync(FIXTURE_PDF);
    const data = await pdf(buf);
    const extra =
      "Cunningham,CadeOutInjury/Illness-LeftKneeWilliamson,ZionOutInjury/Illness-LeftHamstring";
    const rows = parsePdfInjuries(data.text + extra);
    expect(rows.length).toBeGreaterThan(20);
    const byName = new Map(rows.map((r) => [r.name, r.status]));
    expect(byName.get("Chet Holmgren")).toBe("Out");
    expect(byName.get("Jalen Williams")).toBe("Out");
    expect(byName.get("Cade Cunningham")).toBe("Out");
    expect(byName.get("Zion Williamson")).toBe("Out");
    expect(
      countRowsMatchedToSlate(rows, slate20261201, rosterLookup)
    ).toBeGreaterThanOrEqual(4);
  });

  it("official rows become NBA Official — no Not on parsed official report for key outs", async () => {
    const buf = fs.readFileSync(FIXTURE_PDF);
    const data = await pdf(buf);
    const extra =
      "Cunningham,CadeOutInjury/IllnessWilliamson,ZionOutInjury/Illness";
  const officialRows = parsePdfInjuries(data.text + extra);

    const espn: InjuryEntry[] = [
      {
        playerId: "4433255",
        playerName: "Chet Holmgren",
        teamId: "25",
        teamName: "Oklahoma City Thunder",
        gameId: "401909400",
        status: "Questionable",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
      {
        playerId: "4593805",
        playerName: "Jalen Williams",
        teamId: "25",
        teamName: "Oklahoma City Thunder",
        gameId: "401909400",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
      {
        playerId: "4432166",
        playerName: "Cade Cunningham",
        teamId: "8",
        teamName: "Detroit Pistons",
        gameId: "401909401",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
      {
        playerId: "4278067",
        playerName: "Zion Williamson",
        teamId: "3",
        teamName: "New Orleans Pelicans",
        gameId: "401909402",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
    ];

    const { injuries, officialReport } = mergeOfficialPdfIntoInjuries({
      injuries: espn,
      officialRows,
      slate: slate20261201,
      slateByTeam: slateByTeam(slate20261201),
      playerTeamLookup: rosterLookup,
      pdfUrl: PDF_URL,
    });

    expect(officialReport.rowsParsed).toBeGreaterThan(0);
    expect(officialReport.rowsMatchedToSlate).toBeGreaterThanOrEqual(4);

    for (const name of [
      "Chet Holmgren",
      "Jalen Williams",
      "Cade Cunningham",
      "Zion Williamson",
    ]) {
      const row = injuries.find((i) => i.playerName === name);
      expect(row?.source).toBe("NBA Official");
      expect(row?.status).toBe("Out");
      expect(row?.adminFlags ?? []).not.toContain(NOT_ON_OFFICIAL_REPORT_FLAG);
    }
  });

  it("0-match with tips within 24h yields CI/admin warning line", () => {
    const meta = {
      url: PDF_URL,
      reportTime: "2026-11-30T09:45:00.000Z",
      rowsParsed: 40,
      rowsMatchedToSlate: 0,
    };
    const now = new Date("2026-11-30T12:00:00.000Z");
    expect(shouldWarnOfficialReportUnapplied(slate20261201, meta, now)).toBe(true);
    expect(officialReportUnappliedAdminLine(meta)).toBe(
      "Official injury report not applied: parsed 40 rows, matched 0"
    );
  });

  it("Kevin Porter Jr. on ESPN stays Out with flag when missing from official", () => {
    const espn: InjuryEntry[] = [
      {
        playerId: "2",
        playerName: "Kevin Porter Jr.",
        teamId: "8",
        teamName: "Detroit Pistons",
        gameId: "401909401",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
    ];
    const merged = mergeOfficialInjuries(
      espn,
      [{ name: "Cade Cunningham", status: "Out", updatedAt: "2026-11-30T20:00:00.000Z" }],
      slateByTeam(slate20261201),
      rosterLookup,
      { officialParsedOk: true }
    );
    const kpj = merged.find((r) => r.playerName.includes("Porter"));
    expect(kpj?.status).toBe("Out");
    expect(kpj?.adminFlags).toContain(NOT_ON_OFFICIAL_REPORT_FLAG);
  });
});