import { describe, expect, it } from "vitest";
import {
  SCOUT_EST_CREDITS_PER_PULL,
  SCOUT_MONTHLY_BUDGET,
  recordScoutPull,
  scoutBudgetAllowsPull,
  shouldRunScoutThisTick,
} from "../lib/scout-budget";

describe("scout budget", () => {
  it("stops when monthly cap hit", () => {
    const now = new Date("2026-12-15T06:00:00.000Z");
    let meta = recordScoutPull(
      { version: 1, month: "2026-12", creditsUsed: 0, pullCount: 0 },
      now,
      SCOUT_EST_CREDITS_PER_PULL
    );
    for (let i = 0; i < 500 && scoutBudgetAllowsPull(meta, now); i++) {
      meta = recordScoutPull(meta, now, SCOUT_EST_CREDITS_PER_PULL);
    }
    expect(meta.creditsUsed).toBeGreaterThanOrEqual(SCOUT_MONTHLY_BUDGET);
    expect(meta.stopReason).toBe("monthly scout budget");
  });

  it("respects spacing between scout ticks", () => {
    const now = new Date("2026-12-01T06:00:00.000Z");
    const meta = recordScoutPull(
      { version: 1, month: "2026-12", creditsUsed: 0, pullCount: 1, lastPullAt: now.toISOString() },
      now,
      SCOUT_EST_CREDITS_PER_PULL
    );
    expect(shouldRunScoutThisTick(meta, new Date(now.getTime() + 5 * 60_000), 200)).toBe(false);
  });
});