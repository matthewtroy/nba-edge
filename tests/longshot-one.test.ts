import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("one Longshot card", () => {
  it("notBuilt gate never keeps a second Longshot variant label", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(src).toMatch(/multi\.type === "longshot" && notBuilt\.some/);
    expect(src).not.toMatch(/Longshot \(2\)/);
    expect(src).not.toMatch(/label: "Longshot 2"/);
  });

  it("buildLongshot no longer emits Longshot 2/3 variants", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(src).not.toMatch(/Longshot 2/);
    expect(src).not.toMatch(/Longshot 3/);
    expect(src).toMatch(/label: "Longshot"/);
    const start = src.indexOf("function buildLongshot");
    const end = src.indexOf("\nfunction ", start + 20);
    const builtBlock = src.slice(start, end > start ? end : undefined);
    expect(builtBlock).toMatch(/legs: \[c\.leg\.id\]/);
    expect(builtBlock).not.toMatch(/LONGSHOT_COMBINED_MIN/);
  });
});