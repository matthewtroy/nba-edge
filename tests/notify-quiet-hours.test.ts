import { describe, expect, it } from "vitest";
import { inQuietHours } from "../lib/notify-quiet-hours";

describe("notify quiet hours", () => {
  it("detects overnight quiet window in Sydney", () => {
    const late = new Date("2026-11-29T13:30:00.000Z"); // 00:30 Sydney AEDT
    expect(inQuietHours(late, "23:00", "07:00", "Australia/Sydney")).toBe(true);
    const morning = new Date("2026-11-29T20:30:00.000Z"); // 07:30 Sydney
    expect(inQuietHours(morning, "23:00", "07:00", "Australia/Sydney")).toBe(false);
  });
});