import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

function injurySweepCronMinutes(yml: string): number[] {
  const m = yml.match(/cron:\s*"([^"]+)"/);
  if (!m) throw new Error("injury-sweep cron line missing");
  const fields = m[1].split(/\s+/);
  expect(fields.length).toBeGreaterThanOrEqual(5);
  return fields[0].split(",").map((x) => Number(x.trim()));
}

describe("injury-sweep workflow schedule", () => {
  const yml = fs.readFileSync(
    path.join(process.cwd(), ".github/workflows/injury-sweep.yml"),
    "utf8"
  );

  it("fires every 15 minutes across all UTC hours", () => {
    const minutes = injurySweepCronMinutes(yml);
    expect(minutes).toEqual([2, 17, 32, 47]);
    const slotsPerHour = minutes.length;
    expect(24 * slotsPerHour).toBe(96);
    const spacing = minutes.slice(1).map((v, i) => v - minutes[i]);
    expect(spacing).toEqual([15, 15, 15]);
    expect(60 + minutes[0] - minutes[minutes.length - 1]).toBe(15);
  });

  it("does not cancel in-progress sweeps (sparse GitHub scheduler)", () => {
    expect(yml).toMatch(/cancel-in-progress:\s*false/);
  });

  it("keeps ODDS_API_KEY for CLV pre-tip closes", () => {
    expect(yml).toMatch(/ODDS_API_KEY:/);
  });
});