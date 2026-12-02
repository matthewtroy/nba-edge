import type { OddsCacheFile } from "./odds-cache-file.js";
import { sydneyYmd } from "./odds-budget.js";
import {
  SCOUT_PROPS_PROBE_MIN_INTERVAL_MS,
  SCOUT_SLOT_FIRST,
  SCOUT_SLOT_MID,
  SCOUT_SLOT_PREPUBLISH,
  pipelineTickMatchesInstant,
  scoutFollowUpPullSchedule,
  scoutPublishAtForTargetSlate,
} from "./scout-schedule.js";
import type { ScoutOpenReason } from "./scout-window.js";
import { scoutWindowOpenAt } from "./scout-window.js";
import type { SlateGame } from "./types.js";

/** Calendar-month scout allowance (Odds API credits). Adjust here only. */
export const SCOUT_MONTHLY_CAP_CREDITS = 7_200;

/** Stop scouting for the target slate when API header remaining drops below this. */
export const SCOUT_API_CREDITS_FLOOR = 3_000;

export const SCOUT_MAX_PULLS_PER_SYDNEY_DAY = 3;

/** Measured in workflow logs: ~8 games × 10 credits/event on scout pull. */
export const SCOUT_EST_CREDITS_PER_PULL = 80;

/** Cheap prop probe (events list + one player_points). */
export const SCOUT_EST_CREDITS_PER_PROBE = 1;

export const SCOUT_FIRST_PULL_SLOT = SCOUT_SLOT_FIRST;

export interface ScoutMetaFile {
  version: 1;
  month: string;
  creditsUsed: number;
  pullCount: number;
  lastPullAt?: string;
  lastCreditsPerPull?: number;
  stoppedAt?: string;
  stopReason?: string;
  /** Target slate folder date for `pullSlotsToday`. */
  pullSlotsTargetSlateDate?: string;
  /** @deprecated Sydney calendar day — read for migration only. */
  pullSlotsSydneyYmd?: string;
  pullSlotsToday?: string[];
  /** Last Odds API `x-requests-remaining` seen on scout write. */
  apiCreditsRemaining?: number;
  lastPropsProbeAt?: string;
  propsPostedForTarget?: boolean;
  scoutOpenedAt?: string;
  scoutOpenReason?: ScoutOpenReason;
}

export const SCOUT_META_FILE = "scout-meta.json";

export function emptyScoutMeta(now: Date): ScoutMetaFile {
  return {
    version: 1,
    month: sydneyYmd(now).slice(0, 7),
    creditsUsed: 0,
    pullCount: 0,
  };
}

export function migrateScoutMetaFields(meta: ScoutMetaFile): ScoutMetaFile {
  if (meta.pullSlotsTargetSlateDate) return meta;
  if (meta.pullSlotsSydneyYmd) {
    const { pullSlotsSydneyYmd: _legacy, pullSlotsToday: _slots, ...rest } = meta;
    return {
      ...rest,
      pullSlotsToday: [],
    };
  }
  return meta;
}

export function pullSlotsForTargetSlate(meta: ScoutMetaFile, targetSlateDate: string): string[] {
  if (meta.pullSlotsTargetSlateDate !== targetSlateDate) return [];
  return meta.pullSlotsToday ?? [];
}

/** @deprecated use pullSlotsForTargetSlate */
export function pullSlotsForSydneyDay(meta: ScoutMetaFile, _now: Date): string[] {
  return meta.pullSlotsToday ?? [];
}

export function scoutGuardsBlock(
  meta: ScoutMetaFile,
  now: Date,
  targetSlateDate: string,
  apiCreditsRemaining?: number
): string | null {
  const month = sydneyYmd(now).slice(0, 7);
  const creditsUsed = meta.month === month ? meta.creditsUsed : 0;
  if (creditsUsed + SCOUT_EST_CREDITS_PER_PULL > SCOUT_MONTHLY_CAP_CREDITS) {
    return "monthly scout budget";
  }
  const api = apiCreditsRemaining ?? meta.apiCreditsRemaining;
  if (api != null && api < SCOUT_API_CREDITS_FLOOR) {
    return "odds api credits floor";
  }
  const slotsToday = pullSlotsForTargetSlate(meta, targetSlateDate);
  if (slotsToday.length >= SCOUT_MAX_PULLS_PER_SYDNEY_DAY) {
    return "daily scout pull limit";
  }
  return null;
}

export function scoutBudgetAllowsPull(
  meta: ScoutMetaFile,
  now: Date,
  targetSlateDate: string,
  apiCreditsRemaining?: number
): boolean {
  return scoutGuardsBlock(meta, now, targetSlateDate, apiCreditsRemaining) == null;
}

export function scoutPropsProbeDue(
  meta: ScoutMetaFile,
  now: Date,
  targetSlateDate: string,
  windowOpen: boolean,
  propsPosted: boolean
): boolean {
  if (!windowOpen || propsPosted) return false;
  const slots = pullSlotsForTargetSlate(meta, targetSlateDate);
  if (slots.includes(SCOUT_SLOT_FIRST)) return false;
  const last = meta.lastPropsProbeAt ? Date.parse(meta.lastPropsProbeAt) : 0;
  if (Number.isFinite(last) && now.getTime() - last < SCOUT_PROPS_PROBE_MIN_INTERVAL_MS) {
    return false;
  }
  return true;
}

export function scoutPullSlotForTick(
  meta: ScoutMetaFile,
  now: Date,
  targetSlateDate: string,
  priorSlate: SlateGame[]
): string | null {
  const slotsToday = pullSlotsForTargetSlate(meta, targetSlateDate);
  if (!slotsToday.includes(SCOUT_SLOT_FIRST)) {
    return meta.propsPostedForTarget ? SCOUT_SLOT_FIRST : null;
  }
  const openAt = scoutWindowOpenAt(priorSlate, now);
  const publishAt = scoutPublishAtForTargetSlate(targetSlateDate, now);
  for (const row of scoutFollowUpPullSchedule(openAt, publishAt)) {
    if (slotsToday.includes(row.slotId)) continue;
    if (pipelineTickMatchesInstant(now, row.at)) return row.slotId;
  }
  return null;
}

export function shouldRunScoutThisTick(
  meta: ScoutMetaFile,
  now: Date,
  opts: {
    targetSlateDate: string;
    priorSlate: SlateGame[];
    windowOpen: boolean;
    apiCreditsRemaining?: number;
    propsPosted?: boolean;
  }
): boolean {
  if (!opts.windowOpen) return false;
  if (scoutGuardsBlock(meta, now, opts.targetSlateDate, opts.apiCreditsRemaining)) return false;

  const slots = pullSlotsForTargetSlate(meta, opts.targetSlateDate);
  if (!slots.includes(SCOUT_SLOT_FIRST)) {
    return opts.propsPosted === true || meta.propsPostedForTarget === true;
  }
  return scoutPullSlotForTick(meta, now, opts.targetSlateDate, opts.priorSlate) != null;
}

export function recordScoutPropsProbe(
  meta: ScoutMetaFile,
  now: Date,
  creditsUsed: number,
  opts: { apiCreditsRemaining?: number; targetSlateDate: string; propsPosted: boolean }
): ScoutMetaFile {
  const month = sydneyYmd(now).slice(0, 7);
  const base = meta.month === month ? meta : emptyScoutMeta(now);
  return {
    ...base,
    month,
    creditsUsed: base.creditsUsed + creditsUsed,
    lastPropsProbeAt: now.toISOString(),
    propsPostedForTarget: opts.propsPosted,
    apiCreditsRemaining: opts?.apiCreditsRemaining ?? base.apiCreditsRemaining,
    pullSlotsTargetSlateDate: opts.targetSlateDate,
  };
}

export function recordScoutPull(
  meta: ScoutMetaFile,
  now: Date,
  creditsUsed: number,
  opts?: {
    apiCreditsRemaining?: number;
    slotId?: string;
    targetSlateDate?: string;
    priorSlate?: SlateGame[];
    openReason?: ScoutOpenReason;
  }
): ScoutMetaFile {
  const month = sydneyYmd(now).slice(0, 7);
  const base = meta.month === month ? migrateScoutMetaFields(meta) : emptyScoutMeta(now);
  const target =
    opts?.targetSlateDate ?? base.pullSlotsTargetSlateDate ?? sydneyYmd(now);
  const priorSlots =
    base.pullSlotsTargetSlateDate === target ? (base.pullSlotsToday ?? []) : [];
  const slotId =
    opts?.slotId ??
    (opts?.priorSlate
      ? scoutPullSlotForTick(base, now, target, opts.priorSlate)
      : null) ??
    SCOUT_SLOT_FIRST;

  const openAt =
    opts?.priorSlate?.length && !base.scoutOpenedAt
      ? scoutWindowOpenAt(opts.priorSlate, now).toISOString()
      : base.scoutOpenedAt;

  const next: ScoutMetaFile = {
    ...base,
    month,
    creditsUsed: base.creditsUsed + creditsUsed,
    pullCount: base.pullCount + 1,
    lastPullAt: now.toISOString(),
    lastCreditsPerPull: creditsUsed,
    pullSlotsTargetSlateDate: target,
    pullSlotsToday: priorSlots.includes(slotId) ? priorSlots : [...priorSlots, slotId],
    apiCreditsRemaining: opts?.apiCreditsRemaining ?? base.apiCreditsRemaining,
    propsPostedForTarget: true,
    scoutOpenedAt: openAt,
    scoutOpenReason: opts?.openReason ?? base.scoutOpenReason,
  };

  if (next.creditsUsed >= SCOUT_MONTHLY_CAP_CREDITS) {
    next.stoppedAt = now.toISOString();
    next.stopReason = "monthly scout budget";
  } else if (
    next.apiCreditsRemaining != null &&
    next.apiCreditsRemaining < SCOUT_API_CREDITS_FLOOR
  ) {
    next.stoppedAt = now.toISOString();
    next.stopReason = "odds api credits floor";
  } else if ((next.pullSlotsToday?.length ?? 0) >= SCOUT_MAX_PULLS_PER_SYDNEY_DAY) {
    next.stoppedAt = now.toISOString();
    next.stopReason = "daily scout pull limit";
  }
  return next;
}

export function scoutCreditsLogLine(meta: ScoutMetaFile, cache?: OddsCacheFile): string {
  const remaining = SCOUT_MONTHLY_CAP_CREDITS - meta.creditsUsed;
  const api =
    cache?.creditsRemaining != null
      ? ` · Odds API remaining ${cache.creditsRemaining}`
      : meta.apiCreditsRemaining != null
        ? ` · Odds API remaining ${meta.apiCreditsRemaining}`
        : "";
  return `scout credits: ${meta.creditsUsed}/${SCOUT_MONTHLY_CAP_CREDITS} used (${remaining} left, ~${SCOUT_EST_CREDITS_PER_PULL}/pull${api})`;
}