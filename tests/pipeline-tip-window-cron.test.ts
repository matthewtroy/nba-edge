import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { TIP_WINDOW_SWEEP_CRON, resolveCiRunMode } from "../lib/ci-run-mode";

function tipWindowMinutes(yml: string): number[] {
  const re = new RegExp(`- cron: "${TIP_WINDOW_SWEEP_CRON.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`);
  expect(re.test(yml)).toBe(true);
  const [minuteField] = TIP_WINDOW_SWEEP_CRON.split(/\s+/);
  return minuteField.split(",").map((x) => Number(x.trim()));
}

describe("pipeline tip-window sweep crons", () => {
  const yml = fs.readFileSync(
    path.join(process.cwd(), ".github/workflows/pipeline.yml"),
    "utf8"
  );

  it("defines 15-minute blocks in UTC 22–04 tip band", () => {
    const minutes = tipWindowMinutes(yml);
    expect(minutes).toEqual([2, 17, 32, 47]);
    expect(TIP_WINDOW_SWEEP_CRON).toMatch(/^2,17,32,47 22,23,0,1,2,3,4/);
    const hours = TIP_WINDOW_SWEEP_CRON.split(/\s+/)[1].split(",");
    expect(hours).toEqual(["22", "23", "0", "1", "2", "3", "4"]);
    expect(hours.length * minutes.length).toBe(28);
  });

  it("tip-window schedule is idle sweep mode (no full pipeline)", () => {
    const mode = resolveCiRunMode({
      event_name: "schedule",
      schedule: TIP_WINDOW_SWEEP_CRON,
    });
    expect(mode.run_pipeline).toBe("0");
    expect(mode.skip_odds).toBe("1");
  });

  it("fast injury lane and pipeline injury sweep steps exist and are mode-gated (not build-gated)", () => {
    expect(yml).toMatch(/- name: Fast injury lane \(piggyback when pipeline idle\)/);
    expect(yml).toMatch(/- name: Injury sweep \(piggyback with full pipeline\)/);
    for (const stepName of [
      "Fast injury lane (piggyback when pipeline idle)",
      "Injury sweep (piggyback with full pipeline)",
    ]) {
      const block = yml.slice(
        yml.indexOf(`- name: ${stepName}`),
        yml.indexOf("- name: Typecheck pipeline")
      );
      expect(block).toMatch(/\n\s+if: steps\.mode\.outputs\.run_pipeline/);
      expect(block).not.toMatch(/\n\s+if:.*needs\.build/);
    }
  });

  it("pipeline shares injury-sweep concurrency group", () => {
    expect(yml).toMatch(/group: nba-edge-injury-sweep/);
  });
});