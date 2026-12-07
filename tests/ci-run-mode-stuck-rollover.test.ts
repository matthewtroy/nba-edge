import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { resolveCiRunMode, TIP_WINDOW_SWEEP_CRON } from "../lib/ci-run-mode";
import { loadExternalTickContext } from "../lib/ci-external-context";
import type { SlateGame } from "../lib/types";

const sydneyDec7_1645 = new Date("2026-12-07T05:45:00.000Z");
const tipWindowStuck = new Date("2026-12-07T22:17:00.000Z");
const tipWindowMidSlate = new Date("2026-12-01T22:17:00.000Z");

function writeStuckDec7Fixture(root: string): void {
  const finals: SlateGame[] = [
    {
      id: "g1",
      startTime: "2026-12-07T03:00:00.000Z",
      startTimeSydney: "2:00 pm",
      homeTeam: "A",
      awayTeam: "B",
      homeTeamId: "1",
      awayTeamId: "2",
      homeB2B: false,
      awayB2B: false,
      status: "final",
      finalAt: "2026-12-07T05:30:00.000Z",
    },
    {
      id: "g2",
      startTime: "2026-12-07T08:15:00.000Z",
      startTimeSydney: "7:15 pm",
      homeTeam: "C",
      awayTeam: "D",
      homeTeamId: "3",
      awayTeamId: "4",
      homeB2B: false,
      awayB2B: false,
      status: "final",
      finalAt: "2026-12-07T08:15:00.000Z",
    },
  ];
  const dec7 = path.join(root, "2026-12-07");
  fs.mkdirSync(dec7, { recursive: true });
  fs.writeFileSync(path.join(dec7, "slate.json"), JSON.stringify(finals, null, 2));
  fs.writeFileSync(
    path.join(root, "index.json"),
    JSON.stringify(
      {
        updatedAt: "2026-12-06T12:48:11.819Z",
        todayDate: "2026-12-06",
        tomorrowDate: "2026-12-07",
        defaultDate: "2026-12-07",
        dates: [],
        nextPublishAt: "2026-12-06T08:00:00.000Z",
        nextSlateDate: "2026-12-07",
      },
      null,
      2
    )
  );
}

describe("ci run mode stuck rollover", () => {
  it("workflow_dispatch at 16:45 Sydney 7 Dec selects live/scout not sweep", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nba-stuck-mode-"));
    try {
      writeStuckDec7Fixture(tmp);
      const ctx = loadExternalTickContext(tmp, sydneyDec7_1645);
      expect(ctx.stuckRolloverPipeline).toBe(true);
      const mode = resolveCiRunMode({
        event_name: "workflow_dispatch",
        inputs: {},
        wallClock: sydneyDec7_1645,
        externalTick: ctx,
      });
      expect(mode.run_pipeline).toBe("1");
      expect(mode.skip_odds).toBe("0");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("tip window with stuck rollover runs pipeline not sweep-idle", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nba-stuck-tip-"));
    try {
      writeStuckDec7Fixture(tmp);
      const ctx = loadExternalTickContext(tmp, tipWindowStuck);
      const mode = resolveCiRunMode({
        event_name: "workflow_dispatch",
        inputs: {},
        wallClock: tipWindowStuck,
        externalTick: ctx,
      });
      expect(ctx.stuckRolloverPipeline).toBe(true);
      expect(mode.run_pipeline).toBe("1");
      expect(mode.skip_odds).toBe("0");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("tip-window schedule with mid-slate games still selects sweep", () => {
    const mode = resolveCiRunMode({
      event_name: "schedule",
      schedule: TIP_WINDOW_SWEEP_CRON,
      wallClock: tipWindowMidSlate,
      externalTick: { stuckRolloverPipeline: false },
    });
    expect(mode.run_pipeline).toBe("0");
    expect(mode.skip_odds).toBe("1");
  });
});