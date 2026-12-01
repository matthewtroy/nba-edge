import { describe, expect, it } from "vitest";
import {
  isMissedPublishSafetyWindow,
  resolveCiRunModeFromWallClock,
  workflowDispatchHasExplicitInputs,
} from "../lib/ci-external-tick";
import { resolveCiRunMode } from "../lib/ci-run-mode";

describe("external tick mode", () => {
  it("workflow_dispatch without inputs uses wall clock", () => {
    const now = new Date("2026-11-30T10:35:00.000Z");
    const mode = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: {},
      wallClock: now,
    });
    expect(mode.run_pipeline).toBe("1");
    expect(workflowDispatchHasExplicitInputs({})).toBe(false);
    const wall = resolveCiRunModeFromWallClock(now, {});
    expect(wall.settle_only === "1" || wall.run_pipeline === "1").toBe(true);
  });

  it("explicit publish_now input bypasses wall clock", () => {
    const mode = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { publish_now: true },
    });
    expect(mode.publish_now).toBe("1");
    expect(workflowDispatchHasExplicitInputs({ publish_now: true })).toBe(true);
  });

  it("missed publish safety after 9:50pm Sydney without official card", () => {
    const after950 = new Date("2026-11-30T11:05:00.000Z");
    expect(isMissedPublishSafetyWindow(after950, true)).toBe(true);
    expect(isMissedPublishSafetyWindow(after950, false)).toBe(false);
    const before950 = new Date("2026-11-30T10:40:00.000Z");
    expect(isMissedPublishSafetyWindow(before950, true)).toBe(false);
    const mode = resolveCiRunModeFromWallClock(after950, {
      nextSlateMissingOfficial: true,
    });
    expect(mode.missed_publish_safety).toBe("1");
    expect(mode.publish_now).toBe("1");
    expect(mode.scheduled_950).toBe("1");
  });

  it("tip-window UTC tick is sweep idle", () => {
    const idle = new Date("2026-12-01T22:17:00.000Z");
    const mode = resolveCiRunModeFromWallClock(idle, {});
    expect(mode.run_pipeline).toBe("0");
  });
});