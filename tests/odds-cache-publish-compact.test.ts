import { describe, expect, it } from "vitest";
import { compactOddsCacheForPublishRun } from "../lib/odds-cache-file";

describe("compactOddsCacheForPublishRun", () => {
  it("clears legacy global oddsMap when per-slate snapshots exist", () => {
    const cache = {
      oddsMap: { "a|pts|10": { price: 2, bookie: "TAB" } },
      bySlateDate: {
        "2026-12-08": {
          lastPulled: "x",
          oddsMap: { "b|pts|10": { price: 1.8, bookie: "TAB" } },
        },
      },
    };
    expect(compactOddsCacheForPublishRun(cache)).toBe(true);
    expect(cache.oddsMap).toEqual({});
    expect(cache.bySlateDate?.["2026-12-08"]?.oddsMap?.["b|pts|10"]).toBeDefined();
  });
});