import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("Cross-Game SGM retired", () => {
  it("LABELS mark crossGameSgm retired; Best Multi is boostSgm", () => {
    const multis = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    const settle = fs.readFileSync(
      path.join(process.cwd(), "lib/official-bet-settle.ts"),
      "utf8"
    );
    const filterLog = fs.readFileSync(
      path.join(process.cwd(), "lib/multi-filter-log.ts"),
      "utf8"
    );
    expect(multis).toMatch(/crossGameSgm:\s*"Cross-Game SGM Multi \(retired\)"/);
    expect(multis).toMatch(/boostSgm:\s*"Best Multi"/);
    expect(multis).not.toMatch(/crossGameSgm:\s*"Best Double Up"/);
    expect(settle).toMatch(/crossGameSgm:\s*"Cross-Game SGM \(retired\)"/);
    expect(settle).toMatch(/boostSgm:\s*"Best Multi"/);
    expect(filterLog).toMatch(/crossGameSgm:\s*"Cross-Game SGM Multi \(retired\)"/);
  });

  it("buildMultis no longer invokes Cross-Game SGM builder", () => {
    const multis = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(multis).toMatch(/Cross-Game SGM retired/);
    expect(multis).not.toMatch(/buildCrossGameSgm\(crossPool/);
  });

  it("SYSTEM.md still documents historical crossGameSgm type", () => {
    const sys = fs.readFileSync(path.join(process.cwd(), "docs/SYSTEM.md"), "utf8");
    expect(sys).toMatch(/`crossGameSgm`/);
    expect(sys).toMatch(/`doubleUp`/);
    expect(sys).not.toMatch(/Best Double Up \(`type: crossGameSgm`\)/);
  });
});
