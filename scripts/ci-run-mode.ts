#!/usr/bin/env npx tsx
/**
 * Prints GitHub Actions outputs for pipeline mode (used in workflow + local debug).
 * Example: GITHUB_EVENT_NAME=schedule GITHUB_EVENT_SCHEDULE="35 10 * * *" npx tsx scripts/ci-run-mode.ts
 */
import path from "path";
import { fileURLToPath } from "url";
import {
  applyEveningSydneyWallClockGuard,
  resolveBuildSite,
  resolveCiRunMode,
  type CiRunModeOutput,
} from "../lib/ci-run-mode.js";
import { loadExternalTickContext } from "../lib/ci-external-context.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(rootDir, "public/data");

function readEnv(): Parameters<typeof resolveCiRunMode>[0] {
  const event = (process.env.GITHUB_EVENT_NAME ?? "schedule") as "schedule" | "workflow_dispatch";
  if (event === "workflow_dispatch") {
    return {
      event_name: "workflow_dispatch",
      externalTick: loadExternalTickContext(dataRoot),
      inputs: {
        fill_missing: process.env.INPUT_FILL_MISSING,
        settle_only: process.env.INPUT_SETTLE_ONLY,
        publish_now: process.env.INPUT_PUBLISH_NOW,
        republish_card: process.env.INPUT_REPUBLISH_CARD,
        force_republish: process.env.INPUT_FORCE_REPUBLISH,
        force_odds: process.env.INPUT_FORCE_ODDS,
        odds_games: process.env.INPUT_ODDS_GAMES,
        restore_card_from: process.env.INPUT_RESTORE_CARD_FROM,
        backfill_history_from: process.env.INPUT_BACKFILL_HISTORY_FROM,
        backfill_history_to: process.env.INPUT_BACKFILL_HISTORY_TO,
        backfill_regions: process.env.INPUT_BACKFILL_REGIONS,
        backfill_max_credits: process.env.INPUT_BACKFILL_MAX_CREDITS,
        backfill_dry_run: process.env.INPUT_BACKFILL_DRY_RUN,
        history_probe_date: process.env.INPUT_HISTORY_PROBE_DATE,
      },
    };
  }
  return {
    event_name: "schedule",
    schedule: process.env.GITHUB_EVENT_SCHEDULE,
    utc_hm: process.env.UTC_HM,
  };
}

function writeOutputs(mode: CiRunModeOutput): void {
  const entries = Object.entries(mode) as [keyof CiRunModeOutput, string][];
  for (const [k, v] of entries) {
    console.log(`${k}=${v}`);
  }
}

let mode = resolveCiRunMode(readEnv());
const { mode: guarded, rejected } = applyEveningSydneyWallClockGuard(mode, new Date());
mode = guarded;
if (rejected) {
  console.error("ci-run-mode: not an evening slot — cleared evening-primary/backup (Sydney 21:20–23:59 only)");
}
const restoreCardFrom = process.env.INPUT_RESTORE_CARD_FROM ?? "";
mode = { ...mode, build_site: resolveBuildSite(mode, restoreCardFrom) };
writeOutputs(mode);
if (mode.run_pipeline === "0") {
  process.exit(0);
}