import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  EVENING_BACKUP_CRONS,
  EVENING_PRIMARY_WAKE_CRONS,
  REMOVED_EVENING_PUBLISH_CRONS,
  TIP_WINDOW_SWEEP_CRON,
  resolveBuildSite,
  resolveCiRunMode,
} from "../lib/ci-run-mode";

describe("ci run mode", () => {
  it("primary evening wakes settle_first and scheduled_950", () => {
    for (const cron of EVENING_PRIMARY_WAKE_CRONS) {
      const m = resolveCiRunMode({ event_name: "schedule", schedule: cron });
      expect(m.evening_primary).toBe("1");
      expect(m.settle_first).toBe("1");
      expect(m.scheduled_950).toBe("1");
      expect(m.skip_odds).toBe("0");
    }
  });

  it("evening backups pull odds with reserve 0 path", () => {
    for (const cron of EVENING_BACKUP_CRONS) {
      const m = resolveCiRunMode({ event_name: "schedule", schedule: cron });
      expect(m.evening_backup).toBe("1");
      expect(m.scheduled_950).toBe("1");
      expect(m.skip_odds).toBe("0");
    }
  });

  it("workflow_dispatch publish_now pulls odds", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { publish_now: true },
    });
    expect(m.publish_now).toBe("1");
    expect(m.skip_odds).toBe("0");
    expect(m.force_odds).toBe("0");
  });

  it("workflow_dispatch publish_now with force_odds sets both flags", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { publish_now: true, force_odds: true },
    });
    expect(m.publish_now).toBe("1");
    expect(m.force_odds).toBe("1");
    expect(m.skip_odds).toBe("0");
  });

  it("workflow_dispatch history_probe_date skips pipeline", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { history_probe_date: "2026-11-26" },
    });
    expect(m.history_probe).toBe("1");
    expect(m.run_pipeline).toBe("0");
    expect(m.history_probe_date).toBe("2026-11-26");
    expect(resolveBuildSite(m, "")).toBe("0");
  });

  it("workflow_dispatch backfill_history skips pipeline", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: {
        backfill_history_from: "2026-11-01",
        backfill_history_to: "2026-11-10",
      },
    });
    expect(m.backfill_history).toBe("1");
    expect(m.run_pipeline).toBe("0");
    expect(m.backfill_history_from).toBe("2026-11-01");
    expect(m.backfill_history_to).toBe("2026-11-10");
    expect(m.skip_odds).toBe("1");
    expect(m.backfill_regions).toBe("");
    expect(m.backfill_max_credits).toBe("8000");
  });

  it("workflow_dispatch backfill passes regions and max credits", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: {
        backfill_history_from: "2026-11-01",
        backfill_regions: "us",
        backfill_max_credits: 12000,
      },
    });
    expect(m.backfill_regions).toBe("us");
    expect(m.backfill_max_credits).toBe("12000");
  });

  it("workflow_dispatch backfill_dry_run flag", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: {
        backfill_history_from: "2026-11-12",
        backfill_dry_run: true,
      },
    });
    expect(m.backfill_dry_run).toBe("1");
  });

  it("workflow_dispatch republish_card respects force_odds", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { republish_card: true, force_odds: true },
    });
    expect(m.republish_card).toBe("1");
    expect(m.force_odds).toBe("1");
    expect(m.skip_odds).toBe("0");
  });

  it("tip-window cron is sweep-idle (run_pipeline off)", () => {
    const m = resolveCiRunMode({
      event_name: "schedule",
      schedule: TIP_WINDOW_SWEEP_CRON,
    });
    expect(m.run_pipeline).toBe("0");
    expect(resolveBuildSite(m, "")).toBe("0");
  });

  it("workflow yaml drops legacy 21:00 UTC publish slots", () => {
    const yml = fs.readFileSync(
      path.join(process.cwd(), ".github/workflows/pipeline.yml"),
      "utf8"
    );
    for (const cron of REMOVED_EVENING_PUBLISH_CRONS.slice(0, 3)) {
      expect(yml).not.toMatch(new RegExp(`- cron: "${cron.replace(/ /g, " ")}"`));
    }
    expect(yml).toMatch(/52 10 \* \* \*/);
    expect(yml).toMatch(/ci-run-mode/);
    expect(yml).toMatch(/cancel-in-progress: false/);
  });
});