import { describe, expect, it } from "vitest";
import {
  SCOUT_API_CREDITS_FLOOR,
  SCOUT_EST_CREDITS_PER_PULL,
  SCOUT_MAX_PULLS_PER_SYDNEY_DAY,
  SCOUT_MONTHLY_CAP_CREDITS,
  migrateScoutMetaFields,
  recordScoutPull,
  scoutBudgetAllowsPull,
  scoutPropsProbeDue,
  shouldRunScoutThisTick,
} from "../lib/scout-budget";
import { scoutFollowUpPullSchedule, scoutPublishAtForTargetSlate } from "../lib/scout-schedule";
import { scoutWindowOpenAt } from "../lib/scout-window";
import type { SlateGame } from "../lib/types";

const slateGame = (startTime: string, status: string): SlateGame => ({
  id: "g1",
  startTime,
  startTimeSydney: "—",
  homeTeam: "H",
  awayTeam: "A",
  homeTeamId: "1",
  awayTeamId: "2",
  homeB2B: false,
  awayB2B: false,
  status,
});

describe("scout budget", () => {
  it("stops when monthly cap hit", () => {
    const now = new Date("2026-12-15T06:00:00.000Z");
    let meta = recordScoutPull(
      { version: 1, month: "2026-12", creditsUsed: 0, pullCount: 0 },
      now,
      SCOUT_EST_CREDITS_PER_PULL,
      { targetSlateDate: "2026-12-16" }
    );
    for (let i = 0; i < 500 && scoutBudgetAllowsPull(meta, now, "2026-12-16"); i++) {
      meta = recordScoutPull(meta, now, SCOUT_EST_CREDITS_PER_PULL, {
        targetSlateDate: "2026-12-16",
      });
    }
    expect(meta.creditsUsed).toBeGreaterThanOrEqual(SCOUT_MONTHLY_CAP_CREDITS);
    expect(meta.stopReason).toBe("monthly scout budget");
    expect(scoutBudgetAllowsPull(meta, now, "2026-12-16")).toBe(false);
  });

  it("stops when Odds API floor is below 3000", () => {
    const now = new Date("2026-12-01T06:00:00.000Z");
    const meta = { version: 1 as const, month: "2026-12", creditsUsed: 0, pullCount: 0 };
    expect(scoutBudgetAllowsPull(meta, now, "2026-12-02", SCOUT_API_CREDITS_FLOOR)).toBe(true);
    expect(scoutBudgetAllowsPull(meta, now, "2026-12-02", SCOUT_API_CREDITS_FLOOR - 1)).toBe(false);
    expect(
      shouldRunScoutThisTick(meta, now, {
        targetSlateDate: "2026-12-02",
        priorSlate: [],
        windowOpen: true,
        apiCreditsRemaining: SCOUT_API_CREDITS_FLOOR - 1,
        propsPosted: true,
      })
    ).toBe(false);
  });

  it("keys pull slots by target slate date so a late pull on slate A does not block slate B", () => {
    const now = new Date("2026-12-01T14:17:00.000Z");
    const priorA = [slateGame("2026-12-01T14:00:00.000Z", "final")];
    let meta = { version: 1 as const, month: "2026-12", creditsUsed: 0, pullCount: 0 };
    meta = recordScoutPull(meta, now, SCOUT_EST_CREDITS_PER_PULL, {
      targetSlateDate: "2026-12-02",
      priorSlate: priorA,
      slotId: "first",
    });
    expect(meta.pullSlotsTargetSlateDate).toBe("2026-12-02");
    expect(
      shouldRunScoutThisTick(meta, now, {
        targetSlateDate: "2026-12-03",
        priorSlate: priorA,
        windowOpen: true,
        apiCreditsRemaining: 10_000,
        propsPosted: true,
      })
    ).toBe(true);
  });

  it("allows at most two full scout pulls per target slate", () => {
    const prior = [slateGame("2026-12-01T06:00:00.000Z", "final")];
    const target = "2026-12-02";
    const open = scoutWindowOpenAt(prior);
    const publishAt = scoutPublishAtForTargetSlate(target, open);
    const schedule = scoutFollowUpPullSchedule(open, publishAt);
    expect(schedule).toHaveLength(1);
    expect(schedule[0]!.slotId).toBe("prepublish");
    expect(publishAt.getTime() - schedule[0]!.at.getTime()).toBe(10 * 60_000);

    const firstTick = new Date(open.getTime() + 60_000);
    let meta = { version: 1 as const, month: "2026-12", creditsUsed: 0, pullCount: 0, propsPostedForTarget: true };
    expect(
      shouldRunScoutThisTick(meta, firstTick, {
        targetSlateDate: target,
        priorSlate: prior,
        windowOpen: true,
        apiCreditsRemaining: 10_000,
        propsPosted: true,
      })
    ).toBe(true);

    meta = recordScoutPull(meta, firstTick, SCOUT_EST_CREDITS_PER_PULL, {
      targetSlateDate: target,
      priorSlate: prior,
      slotId: "first",
    });

    const midpoint = new Date((open.getTime() + publishAt.getTime()) / 2);
    expect(
      shouldRunScoutThisTick(meta, midpoint, {
        targetSlateDate: target,
        priorSlate: prior,
        windowOpen: true,
        apiCreditsRemaining: 9_000,
        propsPosted: true,
      })
    ).toBe(false);

    const lateTick = new Date(schedule[0]!.at);
    expect(
      shouldRunScoutThisTick(meta, lateTick, {
        targetSlateDate: target,
        priorSlate: prior,
        windowOpen: true,
        apiCreditsRemaining: 9_000,
        propsPosted: true,
      })
    ).toBe(true);
    meta = recordScoutPull(meta, lateTick, SCOUT_EST_CREDITS_PER_PULL, {
      targetSlateDate: target,
      priorSlate: prior,
      slotId: schedule[0]!.slotId,
    });
    expect(meta.pullSlotsToday?.length).toBe(SCOUT_MAX_PULLS_PER_SYDNEY_DAY);
    expect(SCOUT_MAX_PULLS_PER_SYDNEY_DAY).toBe(2);

    expect(
      shouldRunScoutThisTick(meta, lateTick, {
        targetSlateDate: target,
        priorSlate: prior,
        windowOpen: true,
        apiCreditsRemaining: 8_000,
        propsPosted: true,
      })
    ).toBe(false);
    expect(scoutBudgetAllowsPull(meta, lateTick, target, 8_000)).toBe(false);
  });

  it("props probe retries at most once per 30 minutes", () => {
    const now = new Date("2026-12-01T06:00:00.000Z");
    const meta = {
      version: 1 as const,
      month: "2026-12",
      creditsUsed: 0,
      pullCount: 0,
      lastPropsProbeAt: now.toISOString(),
    };
    const tenMinLater = new Date(now.getTime() + 10 * 60_000);
    expect(scoutPropsProbeDue(meta, tenMinLater, "2026-12-02", true, false)).toBe(false);
    const fortyMinLater = new Date(now.getTime() + 40 * 60_000);
    expect(scoutPropsProbeDue(meta, fortyMinLater, "2026-12-02", true, false)).toBe(true);
  });

  it("migrates legacy pullSlotsSydneyYmd without carrying stale slots", () => {
    const migrated = migrateScoutMetaFields({
      version: 1,
      month: "2026-12",
      creditsUsed: 12,
      pullCount: 1,
      pullSlotsSydneyYmd: "2026-12-01",
      pullSlotsToday: ["first"],
    });
    expect(migrated.pullSlotsTargetSlateDate).toBeUndefined();
    expect(migrated.pullSlotsToday).toEqual([]);
    expect(migrated.creditsUsed).toBe(12);
  });
});