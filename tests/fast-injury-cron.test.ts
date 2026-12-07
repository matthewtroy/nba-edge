import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

function cronMinutes(yml: string): number[] {
  const m = yml.match(/cron:\s*"([^"]+)"/);
  if (!m) throw new Error("cron line missing");
  return m[1].split(/\s+/)[0].split(",").map((x) => Number(x.trim()));
}

describe("fast-injury-lane workflow", () => {
  const yml = fs.readFileSync(
    path.join(process.cwd(), ".github/workflows/fast-injury-lane.yml"),
    "utf8"
  );

  it("fires at :02/:17/:32/:47", () => {
    expect(cronMinutes(yml)).toEqual([2, 17, 32, 47]);
  });

  it("does not require Odds API", () => {
    expect(yml).not.toMatch(/ODDS_API_KEY/);
  });

  it("runs fast-injury-lane npm script", () => {
    expect(yml).toMatch(/npm run fast-injury-lane/);
  });
});