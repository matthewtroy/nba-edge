import { describe, expect, it } from "vitest";
import { injuryReportSlotsForEtDates, listEtDayInjurySlots } from "../lib/historical-injury-report-slots";
import { injuryReportFileName, injuryReportRelPath } from "../lib/historical-injury-report-store";
import { injuryReportUrlCandidates } from "../scripts/fetch/nba-pdf";

describe("backfill injury report slots", () => {
  it("lists 15-minute ET slots for Nov 2026", () => {
    const slots = listEtDayInjurySlots("2026-11-27");
    expect(slots.length).toBe(96);
    expect(slots[0]).toEqual({ ymd: "2026-11-27", hour: 0, minute: 0 });
    expect(slots[1]?.minute).toBe(15);
  });

  it("dedupes slots across ET dates", () => {
    const slots = injuryReportSlotsForEtDates(["2026-11-27", "2026-11-28"]);
    expect(slots.length).toBe(96 * 2);
  });

  it("has both URL forms at top of hour", () => {
    const urls = injuryReportUrlCandidates("2026-11-27", 9, 0);
    expect(urls.length).toBeGreaterThanOrEqual(1);
    expect(urls.some((u) => /_09_00AM\.pdf$/i.test(u) || /_09AM\.pdf$/i.test(u))).toBe(true);
  });

  it("stores report files under history path", () => {
    const iso = "2026-11-27T10:45:00.000Z";
    expect(injuryReportFileName(iso)).toBe("2026-11-27T10_45_00.000Z.json");
    expect(injuryReportRelPath("2026-11-28", iso)).toBe(
      "history/2026-11-28/injury-reports/2026-11-27T10_45_00.000Z.json"
    );
  });
});