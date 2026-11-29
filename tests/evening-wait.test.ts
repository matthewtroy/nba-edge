import { describe, expect, it } from "vitest";
import { MAX_SLEEP_MS, nextSydneyWallTime, sleepUntil } from "../lib/evening-wait";

describe("evening-wait", () => {
  it("skips sleep when target is more than 30 minutes away", async () => {
    const now = new Date("2026-11-29T18:50:00.000Z");
    const target = nextSydneyWallTime(now, { hour: 21, minute: 50 });
    const waitMs = target.getTime() - now.getTime();
    expect(waitMs).toBeGreaterThan(MAX_SLEEP_MS);
    const result = await sleepUntil(target, now, () => {});
    expect(result).toBe("skipped_far");
  });

  it("sleeps when target is within 30 minutes", async () => {
    const now = new Date("2026-11-29T10:25:00.000Z");
    const target = new Date(now.getTime() + 80);
    const t0 = Date.now();
    const result = await sleepUntil(target, now, () => {});
    expect(result).toBe("slept");
    expect(Date.now() - t0).toBeGreaterThanOrEqual(50);
  });
});