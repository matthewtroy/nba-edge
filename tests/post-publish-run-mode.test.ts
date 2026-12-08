import { describe, expect, it } from "vitest";
import { blockInjuryDrivenRepublish } from "../lib/post-publish-pipeline-guard";
import { resolveCiRunModeFromWallClock } from "../lib/ci-external-tick";

describe("blockInjuryDrivenRepublish", () => {
  it("blocks bare republish_card dispatch", () => {
    expect(
      blockInjuryDrivenRepublish({
        republishCard: true,
        publishNow: false,
        scheduled950: false,
        settleOnly: false,
        scoutMode: false,
        forceRepublish: false,
      })
    ).toBe(true);
  });

  it("allows publish_now republish", () => {
    expect(
      blockInjuryDrivenRepublish({
        republishCard: true,
        publishNow: true,
        scheduled950: false,
        settleOnly: false,
        scoutMode: false,
        forceRepublish: false,
      })
    ).toBe(false);
  });
});

describe("post-publish dispatcher", () => {
  it("idle sweep when official slate in play at :17 slot", () => {
    const now = new Date("2026-12-07T22:17:00.000Z");
    const mode = resolveCiRunModeFromWallClock(now, {
      dataRoot: "/nonexistent",
    });
    expect(mode.run_pipeline).toBe("0");
    expect(mode.skip_odds).toBe("1");
  });
});