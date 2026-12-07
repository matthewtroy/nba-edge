import { describe, expect, it } from "vitest";
import { publishSlateAlertLines } from "../lib/publish-slate-alerts";

describe("publish slate alerts", () => {
  it("does not error within 20 minutes after official publish Sydney", () => {
    const lines = publishSlateAlertLines({
      now: new Date("2026-12-05T08:10:00.000Z"),
      tipDate: "2026-12-06",
      slateGameCount: 2,
      picks: [{ id: "a" } as never],
      meta: { draftCard: { slateDate: "2026-12-06", draft: true, scoutedAt: "" } },
      officialPublished: false,
      publishTick: true,
    });
    expect(lines.some((l) => l.includes("no official"))).toBe(false);
  });

  it("errors when publish tick passes with no official card", () => {
    const lines = publishSlateAlertLines({
      now: new Date("2026-12-05T08:25:00.000Z"),
      tipDate: "2026-12-06",
      slateGameCount: 2,
      picks: [{ id: "a" } as never],
      meta: { draftCard: { slateDate: "2026-12-06", draft: true, scoutedAt: "" } },
      officialPublished: false,
      publishTick: true,
    });
    expect(lines.some((l) => l.startsWith("::error::") && l.includes("no official"))).toBe(true);
  });

  it("errors when priced counts are 0 but odds were pulled", () => {
    const lines = publishSlateAlertLines({
      now: new Date("2026-12-05T08:00:00.000Z"),
      tipDate: "2026-12-06",
      slateGameCount: 2,
      picks: [{ id: "a", bookiePrices: {} } as never],
      meta: {},
      oddsLastPulled: "2026-12-05T05:33:39.645Z",
      pricedLegCounts: { pts: { total: 100, priced: 0 } },
      officialPublished: false,
      publishTick: true,
    });
    expect(lines.some((l) => l.includes("pricedLegCounts 0"))).toBe(true);
  });
});