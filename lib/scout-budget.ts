import fs from "fs";
import path from "path";
import type { OddsCacheFile } from "./odds-cache-file.js";
import { sydneyYmd } from "./odds-budget.js";
import { sydneyWallClock } from "./ci-run-mode.js";

/** Calendar-month scout allowance (Odds API credits). Adjust here only. */
export const SCOUT_MONTHLY_CAP_CREDITS = 6_000;

/** Stop scouting for the Sydney day when API header remaining drops below this. */
export const SCOUT_API_CREDITS_FLOOR = 3_000;

export const SCOUT_MAX_PULLS_PER_SYDNEY_DAY = 3;

/** Measured in workflow logs: ~8 games × 10 credits/event on scout pull. */
export const SCOUT_EST_CREDITS_PER_PULL = 80;

/** Late-afternoon scout slots (Sydney wall clock). */
export const SCOUT_PM_SLOTS_SYDNEY = [
  { id: "1830", hour: 18, minute: 30 },
  { id: "2030", hour: 20, minute: 30 },
] as const;

export const SCOUT_FIRST_PULL_SLOT = "first";

export interface ScoutMetaFile {
  version: 1;
  month: string;
  creditsUsed: number;
  pullCount: number;
  lastPullAt?: string;
  lastCreditsPerPull?: number;
  stoppedAt?: string;
  stopReason?: string;
  /** Sydney YMD for `pullSlotsToday`. */
  pullSlotsSydneyYmd?: string;
  pullSlotsToday?: string[];
  /** Last Odds API `x-requests-remaining` seen on scout write. */
  apiCreditsRemaining?: number;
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

export function loadScoutMeta(dataRoot: string): ScoutMetaFile {
  const p = path.join(dataRoot, SCOUT_META_FILE);
  if (!fs.existsSync(p)) return emptyScoutMeta(new Date());
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as ScoutMetaFile;
    if (raw?.version === 1) return raw;
  } catch {
    /* corrupt */
  }
  return emptyScoutMeta(new Date());
}

export function writeScoutMeta(dataRoot: string, meta: ScoutMetaFile): void {
  fs.mkdirSync(dataRoot, { recursive: true });
  fs.writeFileSync(path.join(dataRoot, SCOUT_META_FILE), `${JSON.stringify(meta, null, 2)}\n`);
}

export function readOddsCacheCreditsRemaining(dataRoot: string): number | undefined {
  const p = path.join(dataRoot, "odds-cache.json");
  if (!fs.existsSync(p)) return undefined;
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as OddsCacheFile;
    return raw?.creditsRemaining;
  } catch {
    return undefined;
  }
}

export function pullSlotsForSydneyDay(meta: ScoutMetaFile, now: Date): string[] {
  const ymd = sydneyYmd(now);
  if (meta.pullSlotsSydneyYmd !== ymd) return [];
  return meta.pullSlotsToday ?? [];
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

export function scoutGuardsBlock(
  meta: ScoutMetaFile,
  now: Date,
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
  const slotsToday = pullSlotsForSydneyDay(meta, now);
  if (slotsToday.length >= SCOUT_MAX_PULLS_PER_SYDNEY_DAY) {
    return "daily scout pull limit";
  }
  return null;
}

export function scoutBudgetAllowsPull(
  meta: ScoutMetaFile,
  now: Date,
  apiCreditsRemaining?: number
): boolean {
  return scoutGuardsBlock(meta, now, apiCreditsRemaining) == null;
}

export function scoutPullSlotForTick(meta: ScoutMetaFile, now: Date): string | null {
  const slotsToday = pullSlotsForSydneyDay(meta, now);
  if (slotsToday.length === 0) return SCOUT_FIRST_PULL_SLOT;
  for (const slot of SCOUT_PM_SLOTS_SYDNEY) {
    if (!slotsToday.includes(slot.id) && sydneySlotMatches(now, slot)) {
      return slot.id;
    }
  }
  return null;
}

/**
 * 2–3 pulls per Sydney afternoon: first when props appear, then ~6:30pm and ~8:30pm.
 * Never more than {@link SCOUT_MAX_PULLS_PER_SYDNEY_DAY} scout pulls per calendar day.
 */
export function shouldRunScoutThisTick(
  meta: ScoutMetaFile,
  now: Date,
  apiCreditsRemaining?: number
): boolean {
  if (scoutGuardsBlock(meta, now, apiCreditsRemaining)) return false;
  return scoutPullSlotForTick(meta, now) != null;
}

export function recordScoutPull(
  meta: ScoutMetaFile,
  now: Date,
  creditsUsed: number,
  opts?: { apiCreditsRemaining?: number; slotId?: string }
): ScoutMetaFile {
  const month = sydneyYmd(now).slice(0, 7);
  const base = meta.month === month ? meta : emptyScoutMeta(now);
  const ymd = sydneyYmd(now);
  const priorSlots = base.pullSlotsSydneyYmd === ymd ? (base.pullSlotsToday ?? []) : [];
  const slotId = opts?.slotId ?? scoutPullSlotForTick(base, now) ?? SCOUT_FIRST_PULL_SLOT;

  const next: ScoutMetaFile = {
    ...base,
    month,
    creditsUsed: base.creditsUsed + creditsUsed,
    pullCount: base.pullCount + 1,
    lastPullAt: now.toISOString(),
    lastCreditsPerPull: creditsUsed,
    pullSlotsSydneyYmd: ymd,
    pullSlotsToday: priorSlots.includes(slotId) ? priorSlots : [...priorSlots, slotId],
    apiCreditsRemaining: opts?.apiCreditsRemaining ?? base.apiCreditsRemaining,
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