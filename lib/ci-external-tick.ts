/**
 * Maps 15-minute external workflow_dispatch ticks → pipeline mode from wall clock.
 * Used when GitHub schedule crons are unreliable on public repos.
 */

import {
  OFFICIAL_PUBLISH_SYDNEY,
  OFFICIAL_INJURY_SNAPSHOT_SYDNEY,
  OFFICIAL_PRIMARY_WAKE_SYDNEY,
  EVENING_BACKUP_PUBLISH_SYDNEY,
} from "./app-publish-time.js";
import { inMissedPublishGuard } from "./evening-wait.js";
import { isScoutWindowOpen } from "./scout-window.js";
import type { SlateGame } from "./types.js";
import {
  sydneyWallClock,
  isEveningPublishSlotSydney,
  emptyCiRunMode,
  TIP_WINDOW_SWEEP_CRON,
  INJURY_REFRESH_CRON,
  EVENING_JSON_REFRESH_CRON,
  type CiRunModeOutput,
} from "./ci-run-mode.js";
import { postPublishInjuryOnlyDispatch } from "./fast-injury-window.js";

const TRUE = "1";
const FALSE = "0";

function empty(): CiRunModeOutput {
  return emptyCiRunMode();
}

function cronMinuteHourMatches(now: Date, cron: string): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 2) return false;
  const minuteField = parts[0]!;
  const hourField = parts[1]!;
  const utcMin = now.getUTCMinutes();
  const utcHour = now.getUTCHours();
  const minutes = minuteField.split(",").map((x) => Number(x.trim()));
  const hours = hourField.split(",").map((x) => Number(x.trim()));
  const minMatch =
    minuteField === "*" ||
    minutes.some((m) => Math.abs(m - utcMin) <= 7 || (utcMin >= 0 && utcMin < 15 && m < 15));
  const hourMatch = hourField === "*" || hours.includes(utcHour);
  if (!hourMatch) return false;
  if (minuteField === "*") return true;
  return minutes.some((m) => {
    const diff = Math.abs(m - utcMin);
    return diff <= 7 || (m === 0 && utcMin < 8);
  });
}

function isSettleUtcTick(now: Date): boolean {
  const utcMin = now.getUTCMinutes();
  const utcHour = now.getUTCHours();
  return utcMin < 15 && (utcHour === 7 || utcHour === 9);
}

function sydneySlotMatches(
  now: Date,
  target: { hour: number; minute: number },
  toleranceMin = 7
): boolean {
  const { hour, minute } = sydneyWallClock(now);
  if (hour !== target.hour) return false;
  return Math.abs(minute - target.minute) <= toleranceMin;
}

export function workflowDispatchHasExplicitInputs(inputs?: {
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
}): boolean {
  const i = inputs ?? {};
  if (typeof i.restore_card_from === "string" && i.restore_card_from.trim().length >= 7) {
    return true;
  }
  if (typeof i.history_probe_date === "string" && i.history_probe_date.trim().length >= 8) {
    return true;
  }
  if (typeof i.backfill_history_from === "string" && i.backfill_history_from.trim().length >= 8) {
    return true;
  }
  const flags = [
    i.fill_missing,
    i.settle_only,
    i.publish_now,
    i.republish_card,
    i.force_republish,
    i.force_odds,
    i.backfill_dry_run,
  ];
  return flags.some((v) => v === true || v === "true" || v === "1");
}

export type ExternalTickContext = {
  /** Restored public/data root for fast-injury dispatch guard */
  dataRoot?: string;
  /** Next Sydney slate folder lacks published official-card.json */
  nextSlateMissingOfficial?: boolean;
  /** Scout budget allows another pull this month */
  scoutBudgetOk?: boolean;
  /** Prior slate games (today Sydney) when known from data branch */
  priorSlate?: SlateGame[];
  priorSlateTipDate?: string;
  targetSlateDate?: string;
  scoutWindowOpenAt?: string;
  /** Prior slate final / index lag — tip-window ticks must run pipeline not sweep-only */
  stuckRolloverPipeline?: boolean;
  stuckRolloverReason?: string;
};

export function buildStuckRolloverRunMode(
  now: Date,
  ctx: ExternalTickContext
): CiRunModeOutput {
  const o = empty();
  o.run_pipeline = TRUE;
  o.skip_odds = FALSE;
  if (isScoutWindowOpen(now, ctx.priorSlate ?? []) && ctx.scoutBudgetOk === true) {
    o.scout_mode = TRUE;
  }
  return o;
}

function resolveTipWindowSweepMode(now: Date, ctx: ExternalTickContext): CiRunModeOutput {
  if (ctx.stuckRolloverPipeline === true) {
    return buildStuckRolloverRunMode(now, ctx);
  }
  const o = empty();
  o.run_pipeline = FALSE;
  o.skip_odds = TRUE;
  return o;
}

/** After official publish Sydney until publish window ends, force publish when card still missing. */
export function isMissedPublishSafetyWindow(now: Date, nextSlateMissingOfficial: boolean): boolean {
  if (!nextSlateMissingOfficial) return false;
  const { hour, minute } = sydneyWallClock(now);
  if (hour < OFFICIAL_PUBLISH_SYDNEY.hour) return false;
  if (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute < OFFICIAL_PUBLISH_SYDNEY.minute) {
    return false;
  }
  return isEveningPublishSlotSydney(now) || inMissedPublishGuard(now);
}

export function resolveCiRunModeFromWallClock(
  now: Date,
  ctx: ExternalTickContext = {}
): CiRunModeOutput {
  if (isSettleUtcTick(now)) {
    const o = empty();
    o.settle_only = TRUE;
    return o;
  }

  if (cronMinuteHourMatches(now, TIP_WINDOW_SWEEP_CRON)) {
    return resolveTipWindowSweepMode(now, ctx);
  }

  if (isMissedPublishSafetyWindow(now, ctx.nextSlateMissingOfficial === true)) {
    const o = empty();
    o.missed_publish_safety = TRUE;
    o.evening_missed_guard = TRUE;
    o.skip_odds = FALSE;
    o.scheduled_950 = TRUE;
    o.publish_now = TRUE;
    return o;
  }

  if (
    isEveningPublishSlotSydney(now) &&
    (sydneySlotMatches(now, OFFICIAL_INJURY_SNAPSHOT_SYDNEY, 10) ||
      sydneySlotMatches(now, OFFICIAL_PRIMARY_WAKE_SYDNEY, 10))
  ) {
    const o = empty();
    o.evening_primary = TRUE;
    o.settle_first = TRUE;
    o.skip_odds = FALSE;
    o.scheduled_950 = TRUE;
    return o;
  }

  if (
    sydneySlotMatches(now, OFFICIAL_PUBLISH_SYDNEY, 8) ||
    EVENING_BACKUP_PUBLISH_SYDNEY.some((slot) => sydneySlotMatches(now, slot, 8))
  ) {
    const o = empty();
    o.evening_backup = TRUE;
    o.skip_odds = FALSE;
    o.scheduled_950 = TRUE;
    return o;
  }

  if (inMissedPublishGuard(now)) {
    const o = empty();
    o.evening_missed_guard = TRUE;
    o.skip_odds = FALSE;
    o.scheduled_950 = TRUE;
    return o;
  }

  if (ctx.nextSlateMissingOfficial === true && isEveningPublishSlotSydney(now)) {
    const o = empty();
    o.evening_backup = TRUE;
    o.skip_odds = FALSE;
    o.scheduled_950 = TRUE;
    return o;
  }

  if (ctx.stuckRolloverPipeline === true) {
    return buildStuckRolloverRunMode(now, ctx);
  }

  if (isScoutWindowOpen(now, ctx.priorSlate ?? []) && ctx.scoutBudgetOk === true) {
    const o = empty();
    o.scout_mode = TRUE;
    o.skip_odds = FALSE;
    return o;
  }

  if (cronMinuteHourMatches(now, INJURY_REFRESH_CRON) || cronMinuteHourMatches(now, EVENING_JSON_REFRESH_CRON)) {
    return empty();
  }

  if (ctx.dataRoot && postPublishInjuryOnlyDispatch(ctx.dataRoot, now)) {
    return resolveTipWindowSweepMode(now, ctx);
  }

  const idle = empty();
  idle.run_pipeline = TRUE;
  return idle;
}