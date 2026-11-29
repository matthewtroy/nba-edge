import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("best line bookie chip UI", () => {
  it("PickLegRow shows muted chip from bestLineBookieChip", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/PickLegRow.tsx"),
      "utf8"
    );
    expect(src).toContain("bestLineBookieChip");
    expect(src).toContain("BestLineBookieChip");
    expect(
      fs.readFileSync(
        path.join(process.cwd(), "src/components/BestLineBookieChip.tsx"),
        "utf8"
      )
    ).toContain('data-testid="best-line-bookie-chip"');
  });

  it("LegSheet chip sits above bookie list", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/LegSheet.tsx"),
      "utf8"
    );
    expect(src).toContain("bestLineBookieChip");
    const bookiesIdx = src.indexOf(">Bookies<");
    const listIdx = src.indexOf("max-h-32 overflow-y-auto");
    const section = src.slice(bookiesIdx, listIdx);
    expect(section).toContain("<BestLineBookieChip");
  });
});