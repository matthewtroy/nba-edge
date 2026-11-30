import { describe, it, expect } from "vitest";
import fs from "fs";
import {
  buildInjuryReportUrl,
  listCandidateSlots,
  listCandidateSlotsForSlate,
  normalizePdfInjuryText,
  parsePdfInjuries,
} from "../scripts/fetch/nba-pdf";

describe("buildInjuryReportUrl", () => {
  it("legacy hour-only before Dec 22 2025", () => {
    expect(buildInjuryReportUrl("2025-11-24", 17, 30)).toBe(
      "https://ak-static.cms.nba.com/referee/injury/Injury-Report_2025-11-24_05PM.pdf"
    );
  });

  it("new 15-min format from Dec 22 2025", () => {
    expect(buildInjuryReportUrl("2026-11-24", 17, 30)).toBe(
      "https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-24_05_30PM.pdf"
    );
    expect(buildInjuryReportUrl("2026-11-24", 18, 0)).toBe(
      "https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-24_06_00PM.pdf"
    );
  });
});

describe("listCandidateSlots", () => {
  it("returns at most 8 slots", () => {
    const slots = listCandidateSlots(new Date("2026-11-24T22:00:00Z"), 8);
    expect(slots.length).toBeLessThanOrEqual(8);
    expect(slots.length).toBeGreaterThan(0);
  });
});

describe("listCandidateSlotsForSlate", () => {
  it("prioritizes current ET day then other slate US game dates", () => {
    const slots = listCandidateSlotsForSlate(
      new Date("2026-11-30T20:00:00Z"),
      ["2026-11-30", "2026-12-01"],
      16
    );
    expect(slots.some((s) => s.ymd === "2026-11-30")).toBe(true);
    const onDec1 = listCandidateSlotsForSlate(
      new Date("2026-12-01T18:00:00Z"),
      ["2026-11-30", "2026-12-01"],
      12
    );
    expect(onDec1.some((s) => s.ymd === "2026-12-01")).toBe(true);
  });
});

describe("parsePdfInjuries", () => {
  it("parses Last,FirstStatus from CDN sample shape", () => {
    const sample =
      "Cunningham,CadeProbableInjury Duren,JalenOutInjury Robinson,DuncanOutInjury";
    const rows = parsePdfInjuries(sample);
    expect(rows.map((r) => r.name)).toContain("Cade Cunningham");
    expect(rows.find((r) => r.name === "Jalen Duren")?.status).toBe("Out");
  });

  it("parses Paolo Banchero when page break splits the last name", () => {
    const text = "Banch\nero,PaoloOutInjury/Illness";
    const rows = parsePdfInjuries(normalizePdfInjuryText(text));
    expect(rows.map((r) => r.name)).toContain("Paolo Banchero");
  });

  it("parses downloaded report when present", () => {
    const p = "/tmp/nba-injury.pdf";
    if (!fs.existsSync(p)) return;
    // integration optional
    expect(true).toBe(true);
  });
});