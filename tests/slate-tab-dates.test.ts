import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { DataIndexDateEntry, DataIndexFile } from "../lib/data-index";
import { adminDraftPreviewActive } from "../lib/admin-draft-preview";
import { resolveSlateTabDates, slateTabDateAllowed } from "../lib/slate-tab-dates";
import { todayTabLabel, slateTabDateChip } from "../lib/slate-tab-labels";
import { shouldShowSlateBuildingScreen } from "../lib/slate-building-mode";
import { isForwardPreviewSlate } from "../lib/slate-preview";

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

  it("keeps next tab when slate folder missing but index forward games exist", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        todayDate: "2026-12-02",
        tomorrowDate: null,
        nextSlateDate: null,
        dates: [entry("2026-12-02", "2026-12-02T00:00:00.000Z")],
        games: [
          {
            id: "g1",
            away: "BOS",
            home: "MIA",
            tipIso: "2026-12-04T00:30:00.000Z",
            status: "scheduled",
          },
        ],
      }),
      now,
      tz
    );
    expect(tabs.tomorrow).toBe("2026-12-04");
    const index = manualIndex({
      todayDate: "2026-12-02",
      dates: [entry("2026-12-02", "2026-12-02T00:00:00.000Z")],
      games: [
        {
          id: "g1",
          away: "BOS",
          home: "MIA",
          tipIso: "2026-12-04T00:30:00.000Z",
          status: "scheduled",
        },
      ],
    });
    expect(slateTabDateAllowed(index, "2026-12-04", tabs)).toBe(true);
  });

  it("calendar fallback next tab when schedule unknown", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        todayDate: "2026-12-02",
        tomorrowDate: null,
        nextSlateDate: null,
        dates: [entry("2026-12-02", "2026-12-02T00:00:00.000Z")],
      }),
      now,
      tz
    );
    expect(tabs.tomorrow).toBe("2026-12-03");
  });

  it("after Sydney midnight still labels today tab and forward next", () => {
    const now = new Date("2026-12-03T14:05:00.000Z");
    const tabs = resolveSlateTabDates(
      manualIndex({
        todayDate: "2026-12-03",
        tomorrowDate: null,
        nextSlateDate: "2026-12-04",
        dates: [entry("2026-12-03", "2026-12-03T00:00:00.000Z")],
      }),
      now,
      tz
    );
    expect(tabs.viewerTodayYmd).toBe("2026-12-04");
    expect(todayTabLabel(tabs.viewerTodayYmd, tz)).toContain("Today");
    expect(slateTabDateChip(tabs.tomorrow!, tz)).toMatch(/Fri/);
  });
});

describe("missing slate folder UX", () => {
  it("forward tab date without files is preview + building for non-admin", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const index = manualIndex({
      todayDate: "2026-12-02",
      nextSlateDate: "2026-12-04",
      dates: [entry("2026-12-02", "2026-12-02T00:00:00.000Z")],
    });
    const tabs = resolveSlateTabDates(index, now, tz);
    expect(tabs.tomorrow).toBe("2026-12-04");
    expect(isForwardPreviewSlate(index, "2026-12-04", true, now, tz)).toBe(true);
    expect(
      shouldShowSlateBuildingScreen({
        index,
        slateDate: "2026-12-04",
        todayDate: tabs.today,
        slateEmpty: true,
        officialCard: null,
        officialInUse: false,
        previewSlate: true,
      })
    ).toBe(true);
    expect(
      adminDraftPreviewActive({ isAdmin: false, officialInUse: false, building: true })
    ).toBe(false);
    expect(
      adminDraftPreviewActive({ isAdmin: true, officialInUse: false, building: true })
    ).toBe(true);
  });

  it("DateSwitcher source always renders two tabs when next is provided", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/DateSwitcher.tsx"),
      "utf8"
    );
    expect(src).toContain('role="tablist"');
    expect(src).not.toMatch(/if \(!nextSlateDate \|\| nextSlateDate === todayDate\) return null/);
  });
});