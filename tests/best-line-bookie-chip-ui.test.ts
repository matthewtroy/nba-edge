import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("best line bookie chip UI", () => {
  it("PickLegRow shows muted chip from bestLineBookieChip", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/PickLegRow.tsx"),
      "utf8"
    );
    expect(src).toContain("formatBestLineForPicks");
    expect(src).not.toContain("formatBestVsYourBookieLine");
    expect(src).not.toContain("LineMovementBadge");
    expect(src).not.toMatch(/Your best/);
    expect(src).toContain("BestLineBookieChip");
    expect(
      fs.readFileSync(
        path.join(process.cwd(), "src/components/BestLineBookieChip.tsx"),
        "utf8"
      )
    ).toContain('data-testid="best-line-bookie-chip"');
  });

  it("LegSheet uses one BestLineBookieChip and inline bookie select", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/LegSheet.tsx"),
      "utf8"
    );
    expect(src).toContain("legSheetBookieOptions");
    expect(src).toContain("BestLineBookieChip");
    expect(src).toContain("leg-sheet-bookie-select");
    expect(src).not.toContain("leg-sheet-prices");
    expect(src).not.toContain("leg-sheet-bettable-price");
  });
});