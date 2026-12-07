/**
 * Maps GitHub Actions schedule / workflow_dispatch inputs → pipeline env flags.
 * Single source for workflow YAML and vitest.
 */

import { EVENING_PUBLISH_SLOT_START_SYDNEY } from "./app-publish-time.js";
import { DEFAULT_BACKFILL_MAX_CREDITS } from "./backfill-credit-guard.js";
import {
  buildStuckRolloverRunMode,
  resolveCiRunModeFromWallClock,
  workflowDispatchHasExplicitInputs,
  type ExternalTickContext,
} from "./ci-external-tick.js";

export type CiRunModeOutput = {
  settle_only: string;
  fill_missing: string;
  force_odds: string;
  skip_odds: string;
  republish_card: string;
  force_republish: string;
  publish_now: string;
  settle_first: string;
  evening_primary: string;
  evening_backup: string;
  evening_missed_guard: string;
  scheduled_950: string;
  /** After official publish Sydney when next slate still lacks official-card.json */
  missed_publish_safety: string;
  /** Early odds scout: draft card only until official publish */
  scout_mode: string;
  /** When an evening cron fires outside the evening publish window Sydney, skip the pipeline job. */
  run_pipeline: string;
  backfill_history: string;
  backfill_history_from: string;
  backfill_history_to: string;
  /** Comma regions for backfill; empty = au only in script. */
  backfill_regions: string;
  backfill_max_credits: string;
  backfill_dry_run: string;
  history_probe: string;
  history_probe_date: string;
  /** Build Vite site + upload/deploy Pages artifact (skip idle/backfill/probe-only runs). */
  build_site: string;
};

export type CiRunModeInput = {
  event_name: "schedule" | "workflow_dispatch";
  schedule?: string;
  externalTick?: ExternalTickContext;
  inputs?: {
    fill_missing?: boolean | string;
    settle_only?: boolean | string;
    publish_now?: boolean | string;
    republish_card?: boolean | string;
    force_republish?: boolean | string;
    force_odds?: boolean | string;
    odds_games?: number | string;
    restore_card_from?: string;
    backfill_history_from?: string;
    backfill_history_to?: string;
    backfill_regions?: string;
    backfill_max_credits?: number | string;
    backfill_dry_run?: boolean | string;
    history_probe_date?: string;
  };
  /** UTC hour:minute for schedule events when github.event.schedule is empty */
  utc_hm?: string;
  /** Deterministic clock for workflow_dispatch wall-clock routing (tests). */
  wallClock?: Date;
};

const TRUE = "1";
const FALSE = "0";

function boolish(v: boolean | string | undefined): boolean {
  return v === true || v === "true" || v === "1";
}

function empty(): CiRunModeOutput {
  return {
    settle_only: FALSE,
    fill_missing: FALSE,
    force_odds: FALSE,
    skip_odds: TRUE,
    republish_card: FALSE,
    force_republish: FALSE,
    publish_now: FALSE,
    settle_first: FALSE,
    evening_primary: FALSE,
    evening_backup: FALSE,
    evening_missed_guard: FALSE,
    missed_publish_safety: FALSE,
    scheduled_950: FALSE,
    scout_mode: FALSE,
    run_pipeline: TRUE,
    backfill_history: FALSE,
    backfill_history_from: "",
    backfill_history_to: "",
    backfill_regions: "",
    backfill_max_credits: "",
    backfill_dry_run: FALSE,
    history_probe: FALSE,
    history_probe_date: "",
    build_site: TRUE,
  };
}

import { sydneyWallClock } from "./odds-budget.js";
export { sydneyWallClock } from "./odds-budget.js";

const SYDNEY = "Australia/Sydney";

/** Evening publish slots only: 30 min before official publish through 23:59 Australia/Sydney. */
export function isEveningPublishSlotSydney(now: Date): boolean {
  const { hour, minute } = sydneyWallClock(now);
  const start = EVENING_PUBLISH_SLOT_START_SYDNEY;
  const nowMins = hour * 60 + minute;
  const startMins = start.hour * 60 + start.minute;
  if (nowMins < startMins) return false;
  if (hour > 23) return false;
  return true;
}

export function modeTargetsEveningPublish(mode: CiRunModeOutput): boolean {
  return (
    mode.evening_primary === TRUE ||
    mode.evening_backup === TRUE ||
    mode.evening_missed_guard === TRUE ||
    mode.missed_publish_safety === TRUE ||
    mode.publish_now === TRUE
  );
}

/** Strip evening publish flags when the workflow run is outside the Sydney window. */
export function applyEveningSydneyWallClockGuard(
  mode: CiRunModeOutput,
  now: Date
): { mode: CiRunModeOutput; rejected: boolean } {
  if (!modeTargetsEveningPublish(mode)) {
    return { mode, rejected: false };
  }
  if (isEveningPublishSlotSydney(now)) {
    return { mode, rejected: false };
  }
  const next = { ...mode };
  next.evening_primary = FALSE;
  next.evening_backup = FALSE;
  next.evening_missed_guard = FALSE;
  next.scheduled_950 = FALSE;
  if (next.settle_first === TRUE && next.settle_only !== TRUE) {
    next.settle_first = FALSE;
  }
  next.skip_odds = TRUE;
  if (
    next.settle_only !== TRUE &&
    next.fill_missing !== TRUE &&
    next.republish_card !== TRUE &&
    next.publish_now !== TRUE &&
    next.force_odds !== TRUE
  ) {
    next.run_pipeline = FALSE;
  }
  return { mode: next, rejected: true };
}

function sydneyHmFromUtcCron(
  cron: string,
  year: number,
  month: number,
  day: number
): string {
  const m = /^(\d+)\s+(\d+)\s/.exec(cron.trim());
  if (!m) return "?";
  const minute = Number(m[1]);
  const hourUtc = Number(m[2]);
  const utc = new Date(Date.UTC(year, month - 1, day, hourUtc, minute));
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(utc);
}

/** Map workflow cron (UTC minute/hour) to Sydney local on reference AEDT/AEST calendar days. */
export function cronToSydneyLabels(cron: string): { aedt: string; aest: string } {
  return {
    aedt: `${sydneyHmFromUtcCron(cron, 2026, 11, 30)} AEDT`,
    aest: `${sydneyHmFromUtcCron(cron, 2026, 7, 1)} AEST`,
  };
}

export const SETTLE_CRONS = ["0 7 * * *", "0 9 * * *"] as const;

export const INJURY_REFRESH_CRON = "0,30 19,20,21,22,23,0,1,2,3 * * *";

/** JSON refresh only — no odds pull, no publish. */
export const EVENING_JSON_REFRESH_CRON = "0,30 7,8,9,10,11 * * *";

/** Wake early UTC; sleep until official publish Sydney before odds + publish. */
export const EVENING_PRIMARY_WAKE_CRONS = ["35 8 * * *", "35 9 * * *"] as const;

/** Direct publish attempts at fixed Sydney times (AEDT + AEST UTC mirrors). */
export const EVENING_BACKUP_CRONS = [
  "2 8 * * *",
  "5 8 * * *",
  "20 8 * * *",
  "40 8 * * *",
  "2 9 * * *",
  "5 9 * * *",
  "20 9 * * *",
  "40 9 * * *",
] as const;

export const EVENING_MISSED_GUARD_CRONS = ["59 12 * * *", "59 13 * * *"] as const;

/**
 * Sydney-morning UTC band: 15-min injury/CLV sweeps only (no full pipeline / no build).
 * Covers ~2h before typical :00/:30 ET tips through last tip (22–04 UTC).
 */
export const TIP_WINDOW_SWEEP_CRON = "2,17,32,47 22,23,0,1,2,3,4 * * *";

/** @deprecated removed from workflow — kept for tests ensuring absence. */
export const REMOVED_EVENING_PUBLISH_CRONS = [
  "0 10 * * *",
  "10 10 * * *",
  "20 10 * * *",
  "0 11 * * *",
] as const;

function resolveSchedule(cron: string): CiRunModeOutput {
  const base = empty();
  if ((SETTLE_CRONS as readonly string[]).includes(cron)) {
    base.settle_only = TRUE;
    return base;
  }
  if (cron === INJURY_REFRESH_CRON) {
    return base;
  }
  if (cron === EVENING_JSON_REFRESH_CRON) {
    return base;
  }
  if ((EVENING_PRIMARY_WAKE_CRONS as readonly string[]).includes(cron)) {
    base.evening_primary = TRUE;
    base.settle_first = TRUE;
    base.skip_odds = FALSE;
    base.scheduled_950 = TRUE;
    return base;
  }
  if ((EVENING_BACKUP_CRONS as readonly string[]).includes(cron)) {
    base.evening_backup = TRUE;
    base.skip_odds = FALSE;
    base.scheduled_950 = TRUE;
    return base;
  }
  if ((EVENING_MISSED_GUARD_CRONS as readonly string[]).includes(cron)) {
    base.evening_missed_guard = TRUE;
    base.skip_odds = FALSE;
    base.scheduled_950 = TRUE;
    return base;
  }
  if (cron === TIP_WINDOW_SWEEP_CRON) {
    return base;
  }
  return base;
}

export function emptyCiRunMode(): CiRunModeOutput {
  return empty();
}

export function resolveCiRunMode(input: CiRunModeInput): CiRunModeOutput {
  const i = input.inputs ?? {};
  if (input.event_name === "workflow_dispatch") {
    if (!workflowDispatchHasExplicitInputs(i)) {
      return resolveCiRunModeFromWallClock(
        input.wallClock ?? new Date(),
        input.externalTick ?? {}
      );
    }
    const base = empty();
    const probeDate =
      typeof i.history_probe_date === "string" ? i.history_probe_date.trim() : "";
    if (probeDate.length >= 8) {
      base.history_probe = TRUE;
      base.history_probe_date = probeDate;
      base.run_pipeline = FALSE;
      base.skip_odds = TRUE;
      return base;
    }
    const backfillFrom =
      typeof i.backfill_history_from === "string" ? i.backfill_history_from.trim() : "";
    if (backfillFrom.length >= 8) {
      base.backfill_history = TRUE;
      base.backfill_history_from = backfillFrom;
      base.backfill_history_to =
        typeof i.backfill_history_to === "string" ? i.backfill_history_to.trim() : "";
      base.backfill_regions =
        typeof i.backfill_regions === "string" ? i.backfill_regions.trim() : "";
      const maxRaw = i.backfill_max_credits;
      const maxStr =
        typeof maxRaw === "number"
          ? String(maxRaw)
          : typeof maxRaw === "string"
            ? maxRaw.trim()
            : "";
      base.backfill_max_credits =
        maxStr && Number.isFinite(Number(maxStr)) && Number(maxStr) > 0
          ? maxStr
          : String(DEFAULT_BACKFILL_MAX_CREDITS);
      base.backfill_dry_run = boolish(i.backfill_dry_run) ? TRUE : FALSE;
      base.run_pipeline = FALSE;
      base.skip_odds = TRUE;
      return base;
    }
    const restoreFrom =
      typeof i.restore_card_from === "string" ? i.restore_card_from.trim() : "";
    if (restoreFrom.length >= 7) {
      base.skip_odds = TRUE;
      return base;
    }
    if (boolish(i.fill_missing)) {
      base.fill_missing = TRUE;
      base.skip_odds = TRUE;
      return base;
    }
    if (boolish(i.settle_only)) {
      base.settle_only = TRUE;
      return base;
    }
    if (boolish(i.publish_now)) {
      base.publish_now = TRUE;
      base.skip_odds = FALSE;
      if (boolish(i.force_odds)) {
        base.force_odds = TRUE;
      }
      return base;
    }
    if (boolish(i.republish_card)) {
      base.republish_card = TRUE;
      base.skip_odds = boolish(i.force_odds) ? FALSE : TRUE;
      base.force_odds = boolish(i.force_odds) ? TRUE : FALSE;
      base.force_republish = boolish(i.force_republish) ? TRUE : FALSE;
      return base;
    }
    if (boolish(i.force_odds)) {
      base.force_odds = TRUE;
      base.skip_odds = FALSE;
      return base;
    }
    return base;
  }

  if (input.event_name === "schedule") {
    const cron = input.schedule?.trim();
    if (cron) {
      const mode = resolveSchedule(cron);
      if (
        cron === TIP_WINDOW_SWEEP_CRON &&
        input.externalTick?.stuckRolloverPipeline === true
      ) {
        return buildStuckRolloverRunMode(input.wallClock ?? new Date(), input.externalTick);
      }
      if (cron === TIP_WINDOW_SWEEP_CRON) {
        mode.run_pipeline = FALSE;
        mode.skip_odds = TRUE;
      }
      return mode;
    }
    const hm = input.utc_hm ?? "";
    if (hm === "07:00" || hm === "09:00") {
      const o = empty();
      o.settle_only = TRUE;
      return o;
    }
  }
  return empty();
}

export function pipelinePullTrigger(mode: CiRunModeOutput): string | undefined {
  if (mode.publish_now === TRUE) return "publish_now";
  if (mode.scheduled_950 === TRUE) return "scheduled_950";
  return undefined;
}

/** Mirrors pipeline.yml Build site / Upload Pages / deploy gating. */
export function resolveBuildSite(
  mode: CiRunModeOutput,
  restoreCardFrom: string
): string {
  if (mode.backfill_history === TRUE || mode.history_probe === TRUE) {
    return FALSE;
  }
  const restore = restoreCardFrom.trim();
  if (restore.length >= 7) {
    return TRUE;
  }
  return mode.run_pipeline;
}