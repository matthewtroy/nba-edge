import { describe, expect, it } from "vitest";
import { LEGACY_PLAYBOOK_P_TO_R, normalizePlaybookPlayId } from "../lib/playbook/play-ids";

describe("playbook play ids — legacy P→R", () => {
  it("maps each legacy P id once", () => {
    expect(LEGACY_PLAYBOOK_P_TO_R.P1).toBe("R3");
    expect(LEGACY_PLAYBOOK_P_TO_R.P2).toBe("R2");
    expect(LEGACY_PLAYBOOK_P_TO_R.P3).toBe("R4");
    expect(LEGACY_PLAYBOOK_P_TO_R.P4).toBe("R6");
    expect(LEGACY_PLAYBOOK_P_TO_R.P6).toBe("R1");
    expect(LEGACY_PLAYBOOK_P_TO_R.P7).toBe("R7");
    expect(LEGACY_PLAYBOOK_P_TO_R.P5).toBeUndefined();
  });

  it("normalizes R and legacy tags", () => {
    expect(normalizePlaybookPlayId("R2")).toBe("R2");
    expect(normalizePlaybookPlayId("P2")).toBe("R2");
    expect(normalizePlaybookPlayId("P5")).toBeNull();
  });
});