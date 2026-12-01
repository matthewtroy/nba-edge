import { describe, expect, it } from "vitest";
import { slateUnpublishedForSlate } from "../lib/publish-watchdog";

describe("publish watchdog", () => {
  it("shows slate not published by 10:15pm Sydney", () => {
    const now = new Date("2026-11-30T11:20:00.000Z");
    const alert = slateUnpublishedForSlate("2026-12-01", "2026-12-01", false, now);
    expect(alert.show).toBe(true);
    expect(alert.message).toMatch(/10:15pm Sydney/i);
  });

  it("hidden when official card exists", () => {
    const now = new Date("2026-11-30T11:20:00.000Z");
    const alert = slateUnpublishedForSlate("2026-12-01", "2026-12-01", true, now);
    expect(alert.show).toBe(false);
  });
});