import fs from "fs";
import path from "path";
import type { OddsCacheFile } from "./odds-cache-file.js";
import { sydneyYmd } from "./odds-budget.js";

/** December 2025 planning allowance from task brief (credits). */
export const SCOUT_PLAN_CREDITS = 13_000;
export const SCOUT_BUDGET_BUFFER = 1.2;
export const SCOUT_MONTHLY_BUDGET = Math.floor(SCOUT_PLAN_CREDITS * SCOUT_BUDGET_BUFFER);

/** Measured in workflow logs: ~8 games × 10 credits/event on scout pull. */
export const SCOUT_EST_CREDITS_PER_PULL = 80;

export interface ScoutMetaFile {
  version: 1;
  month: string;
  creditsUsed: number;
  pullCount: number;
  lastPullAt?: string;
  lastCreditsPerPull?: number;
  stoppedAt?: string;
  stopReason?: string;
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

export function scoutBudgetAllowsPull(meta: ScoutMetaFile, now: Date): boolean {
  const month = sydneyYmd(now).slice(0, 7);
  const creditsUsed = meta.month === month ? meta.creditsUsed : 0;
  return creditsUsed + SCOUT_EST_CREDITS_PER_PULL <= SCOUT_MONTHLY_BUDGET;
}

/** Minimum spacing between scout pulls (~hourly with December budget). */
export function shouldRunScoutThisTick(meta: ScoutMetaFile, now: Date, windowMinutesLeft: number): boolean {
  if (!scoutBudgetAllowsPull(meta, now)) return false;
  if (!meta.lastPullAt) return true;
  const elapsedMin = (now.getTime() - Date.parse(meta.lastPullAt)) / 60_000;
  const pullsLeft = Math.max(
    1,
    Math.floor((SCOUT_MONTHLY_BUDGET - meta.creditsUsed) / SCOUT_EST_CREDITS_PER_PULL)
  );
  const minGap = scoutIntervalMinutes(windowMinutesLeft, pullsLeft);
  return elapsedMin >= minGap;
}

export function scoutIntervalMinutes(windowMinutesLeft: number, pullsRemaining: number): number {
  if (pullsRemaining <= 0) return Infinity;
  const spread = Math.ceil(windowMinutesLeft / pullsRemaining);
  return Math.max(60, Math.min(120, spread));
}

export function recordScoutPull(
  meta: ScoutMetaFile,
  now: Date,
  creditsUsed: number
): ScoutMetaFile {
  const month = sydneyYmd(now).slice(0, 7);
  const base = meta.month === month ? meta : emptyScoutMeta(now);
  const next: ScoutMetaFile = {
    ...base,
    month,
    creditsUsed: base.creditsUsed + creditsUsed,
    pullCount: base.pullCount + 1,
    lastPullAt: now.toISOString(),
    lastCreditsPerPull: creditsUsed,
  };
  if (next.creditsUsed >= SCOUT_MONTHLY_BUDGET) {
    next.stoppedAt = now.toISOString();
    next.stopReason = "monthly scout budget";
  }
  return next;
}

export function scoutCreditsLogLine(meta: ScoutMetaFile, cache?: OddsCacheFile): string {
  const remaining = SCOUT_MONTHLY_BUDGET - meta.creditsUsed;
  const api =
    cache?.creditsRemaining != null
      ? ` · Odds API remaining ${cache.creditsRemaining}`
      : "";
  return `scout credits: ${meta.creditsUsed}/${SCOUT_MONTHLY_BUDGET} used (${remaining} left, ~${SCOUT_EST_CREDITS_PER_PULL}/pull${api})`;
}