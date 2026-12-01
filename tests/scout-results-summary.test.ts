import { describe, expect, it } from "vitest";
import { formatEarlyVsPublishAdminLines } from "../lib/scout-results-summary";
import type { ScoutPriceTrackFile } from "../lib/scout-price-track";

describe("Early vs publish vs close admin", () => {
  it("formats overall summary", () => {
    const track: ScoutPriceTrackFile = {
      version: 1,
      slateDate: "2026-12-01",
      updatedAt: "2026-12-01T00:00:00.000Z",
      legs: {
        a: { legId: "a", firstScoutPrice: 2.4, publishPrice: 2.2, closePrice: 2.1 },
        b: { legId: "b", firstScoutPrice: 3.0, publishPrice: 2.8, closePrice: 2.5 },
      },
    };
    const lines = formatEarlyVsPublishAdminLines(track);
    expect(lines[0]).toMatch(/Early vs publish vs close/);
    expect(lines[1]).toMatch(/first scout avg/);
  });
});