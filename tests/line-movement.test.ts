import { describe, expect, it } from "vitest";
import { lineMovementBadge, lineMovementToneClass } from "../lib/line-movement";

describe("line movement badge", () => {
  it("shows shortened movement in green class", () => {
    const b = lineMovementBadge(2.1, 1.85);
    expect(b?.label).toBe("$2.10 → $1.85");
    expect(b?.tone).toBe("shortened");
    expect(lineMovementToneClass(b!.tone)).toContain("green");
  });

  it("shows drifted movement", () => {
    const b = lineMovementBadge(1.85, 2.1);
    expect(b?.tone).toBe("drifted");
  });

  it("hidden when unchanged", () => {
    expect(lineMovementBadge(2.1, 2.1)).toBeNull();
  });
});