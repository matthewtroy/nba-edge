/**
 * Maps GitHub Actions schedule / workflow_dispatch inputs → pipeline env flags.
 * Single source for workflow YAML and vitest.
 */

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
};

export type CiRunModeInput = {
  event_name: "schedule" | "workflow_dispatch";
  schedule?: string;
  inputs?: {
    fill_missing?: boolean | string;
    settle_only?: boolean | string;
    publish_now?: boolean | string;
    republish_card?: boolean | string;
    force_republish?: boolean | string;
    force_odds?: boolean | string;
    odds_games?: number | string;
  };
  /** UTC hour:minute for schedule events when github.event.schedule is empty */
  utc_hm?: string;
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
    scheduled_950: FALSE,
  };
}

export const SETTLE_CRONS = ["0 7 * * *", "0 9 * * *"] as const;

export const INJURY_REFRESH_CRON = "0,30 19,20,21,22,23,0,1,2,3 * * *";

/** JSON refresh only — no odds pull, no publish. */
export const EVENING_JSON_REFRESH_CRON = "0,30 10,11,12,13,14 * * *";

/** Wake early UTC; sleep until 21:50 Sydney before odds + publish. */
export const EVENING_PRIMARY_WAKE_CRONS = ["35 10 * * *", "35 11 * * *"] as const;

/** Direct publish attempts at fixed Sydney times (AEDT + AEST UTC mirrors). */
export const EVENING_BACKUP_CRONS = [
  "52 10 * * *",
  "5 11 * * *",
  "20 11 * * *",
  "40 11 * * *",
  "52 11 * * *",
  "5 12 * * *",
  "20 12 * * *",
  "40 12 * * *",
] as const;

export const EVENING_MISSED_GUARD_CRONS = ["59 12 * * *", "59 13 * * *"] as const;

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
  return base;
}

export function resolveCiRunMode(input: CiRunModeInput): CiRunModeOutput {
  const i = input.inputs ?? {};
  if (input.event_name === "workflow_dispatch") {
    const base = empty();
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
    if (cron) return resolveSchedule(cron);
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