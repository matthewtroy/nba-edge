import { describe, expect, it } from "vitest";
import type { DataIndexDateEntry, DataIndexFile } from "../lib/data-index";
import { resolveSlateTabDates } from "../lib/slate-tab-dates";

const entry = (
  date: string,
  firstTipIso: string,
  overrides: Partial<DataIndexDateEntry> = {}
): DataIndexDateEntry => ({
  date,
  status: "official",
  statusLabel: "Official",
  gameCount: 8,
  legCount: 100,
  multiCount: 6,
  lastUpdated: "2026-12-02T10:00:00.000Z",
  firstTipIso,
  ...overrides,
});

function manualIndex(
  partial: Partial<DataIndexFile> & Pick<DataIndexFile, "dates">
): DataIndexFile {
  return {
    updatedAt: "2026-12-02T10:00:00.000Z",
    todayDate: "2026-12-02",
    tomorrowDate: null,
    defaultDate: "2026-12-02",
    ...partial,
  };
}

const tz = "Australia/Sydney";

describe("resolveSlateTabDates", () => {
  it("(a) today and tomorrow both published in index", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        todayDate: "2026-12-02",
        tomorrowDate: "2026-12-03",
        nextSlateDate: "2026-12-03",
        dates: [
          entry("2026-12-02", "2026-12-02T00:00:00.000Z"),
          entry("2026-12-03", "2026-12-03T00:00:00.000Z"),
        ],
      }),
      now,
      tz
    );
    expect(tabs.today).toBe("2026-12-02");
    expect(tabs.tomorrow).toBe("2026-12-03");
  });

  it("(b) today published + tomorrow draft-only via nextSlateDate", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        todayDate: "2026-12-02",
        tomorrowDate: "2026-12-02",
        nextSlateDate: "2026-12-03",
        dates: [entry("2026-12-02", "2026-12-02T00:00:00.000Z")],
      }),
      now,
      tz
    );
    expect(tabs.today).toBe("2026-12-02");
    expect(tabs.tomorrow).toBe("2026-12-03");
  });

  it("(c) after local midnight, no local slate — settled today tab + forward next only", () => {
    const now = new Date("2026-12-03T02:00:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        todayDate: "2026-12-03",
        tomorrowDate: null,
        nextSlateDate: "2026-12-04",
        defaultDate: "2026-12-02",
        dates: [
          entry("2026-12-02", "2026-12-02T00:00:00.000Z", {
            status: "locked_at_tip",
            statusLabel: "Locked",
          }),
        ],
      }),
      now,
      tz
    );
    expect(tabs.viewerTodayYmd).toBe("2026-12-03");
    expect(tabs.noGamesToday).toBe(true);
    expect(tabs.today).toBe("2026-12-02");
    expect(tabs.tomorrow).toBe("2026-12-04");
  });

  it("does not collapse tabs when index.tomorrowDate equals today folder", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        tomorrowDate: "2026-12-02",
        nextSlateDate: "2026-12-02",
        dates: [
          entry("2026-12-02", "2026-12-02T00:00:00.000Z"),
          entry("2026-12-03", "2026-12-03T00:00:00.000Z"),
        ],
      }),
      now,
      tz
    );
    expect(tabs.today).toBe("2026-12-02");
    expect(tabs.tomorrow).toBe("2026-12-03");
  });
});