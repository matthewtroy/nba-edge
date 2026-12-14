import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("Results notBuilt UI", () => {
  it("lists official-card notBuilt per slate, collapsed, SGM by style", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/screens/ResultsScreen.tsx"),
      "utf8"
    );
    expect(src).toMatch(/NotBuiltBySlateSection/);
    expect(src).toMatch(/notBuiltBySlate/);
    expect(src).toMatch(/gamesSgmNotBuilt/);
    expect(src).toMatch(/GAMES_SGM_STYLE_LABELS/);
    expect(src).toMatch(/highProbability/);
    expect(src).toMatch(/useState\(false\)/);
  });
});
