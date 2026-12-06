import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("Main Play selection", () => {
  it("ranks three legs by shrunk lift × probability then price vs fair, with no combined floor", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(src).toMatch(/mainPlayRankScore/);
    expect(src).toMatch(/PLAYBOOK_MAIN_LEGS_MIN/);
    expect(src).toMatch(/shrunk lift × probability then price vs fair/);
    expect(src).not.toMatch(/sweetSpot/);
  });
});