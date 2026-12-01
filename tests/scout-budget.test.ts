import { describe, expect, it } from "vitest";
import {
  SCOUT_API_CREDITS_FLOOR,
  SCOUT_EST_CREDITS_PER_PULL,
  SCOUT_MONTHLY_CAP_CREDITS,
  SCOUT_MAX_PULLS_PER_SYDNEY_DAY,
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
    expect(meta.creditsUsed).toBeGreaterThanOrEqual(SCOUT_MONTHLY_CAP_CREDITS);
    expect(meta.stopReason).toBe("monthly scout budget");
    expect(scoutBudgetAllowsPull(meta, now)).toBe(false);
  });

  it("stops when Odds API floor is below 3000", () => {
    const now = new Date("2026-12-01T06:00:00.000Z");
    const meta = { version: 1 as const, month: "2026-12", creditsUsed: 0, pullCount: 0 };
    expect(scoutBudgetAllowsPull(meta, now, SCOUT_API_CREDITS_FLOOR)).toBe(true);
    expect(scoutBudgetAllowsPull(meta, now, SCOUT_API_CREDITS_FLOOR - 1)).toBe(false);
    expect(shouldRunScoutThisTick(meta, now, SCOUT_API_CREDITS_FLOOR - 1)).toBe(false);
  });

  it("allows at most three scout pulls per Sydney calendar day", () => {
    const open = new Date("2026-12-01T06:00:00.000Z");
    let meta = { version: 1 as const, month: "2026-12", creditsUsed: 0, pullCount: 0 };
    expect(shouldRunScoutThisTick(meta, open, 10_000)).toBe(true);
    meta = recordScoutPull(meta, open, SCOUT_EST_CREDITS_PER_PULL, { apiCreditsRemaining: 10_000 });
    expect(shouldRunScoutThisTick(meta, open, 10_000)).toBe(false);

    const slot1830 = new Date("2026-12-01T07:35:00.000Z");
    expect(shouldRunScoutThisTick(meta, slot1830, 10_000)).toBe(true);
    meta = recordScoutPull(meta, slot1830, SCOUT_EST_CREDITS_PER_PULL, { apiCreditsRemaining: 9_000 });

    const slot2030 = new Date("2026-12-01T09:35:00.000Z");
    expect(shouldRunScoutThisTick(meta, slot2030, 10_000)).toBe(true);
    meta = recordScoutPull(meta, slot2030, SCOUT_EST_CREDITS_PER_PULL, { apiCreditsRemaining: 8_000 });
    expect(meta.pullSlotsToday?.length).toBe(SCOUT_MAX_PULLS_PER_SYDNEY_DAY);

    const extra = new Date("2026-12-01T09:50:00.000Z");
    expect(shouldRunScoutThisTick(meta, extra, 10_000)).toBe(false);
    expect(scoutBudgetAllowsPull(meta, extra, 10_000)).toBe(false);
  });
});