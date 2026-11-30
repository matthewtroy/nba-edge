import fs from "fs";
import path from "path";
import type { OddsCacheFile } from "./odds-cache-file.js";
import {
  BACKFILL_HISTORICAL_MARKETS,
  parseBackfillRegions,
} from "./historical-odds-request.js";

export const BACKFILL_CREDITS_PER_CALL = 10;
export const DEFAULT_BACKFILL_MAX_CREDITS = 8000;
export const BACKFILL_MIN_REMAINING_AFTER = 5000;

/** Odds API historical cost model: games × markets × regions × 10 credits. */
export function estimateBackfillCredits(
  games: number,
  regions: string[] = parseBackfillRegions(),
  markets: readonly string[] = BACKFILL_HISTORICAL_MARKETS
): number {
  const g = Math.max(0, games);
  const marketCount = markets.length;
  const regionCount = Math.max(1, regions.length);
  return g * marketCount * regionCount * BACKFILL_CREDITS_PER_CALL;
}

export function parseBackfillMaxCredits(envValue?: string): number {
  const raw =
    (envValue && envValue.trim()) ||
    process.env.BACKFILL_MAX_CREDITS?.trim() ||
    String(DEFAULT_BACKFILL_MAX_CREDITS);
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_BACKFILL_MAX_CREDITS;
}

export type BackfillCreditGuardInput = {
  estimate: number;
  maxCredits: number;
  creditsRemaining?: number;
};

export type BackfillCreditGuardVerdict = {
  abort: boolean;
  reason?: string;
  remainingAfter?: number;
};

export function evaluateBackfillCreditGuard(
  input: BackfillCreditGuardInput
): BackfillCreditGuardVerdict {
  if (input.estimate > input.maxCredits) {
    return {
      abort: true,
      reason: `estimate ${input.estimate} exceeds cap ${input.maxCredits}`,
    };
  }
  if (input.creditsRemaining != null) {
    const remainingAfter = input.creditsRemaining - input.estimate;
    if (remainingAfter < BACKFILL_MIN_REMAINING_AFTER) {
      return {
        abort: true,
        reason: `would leave ${remainingAfter} credits (floor ${BACKFILL_MIN_REMAINING_AFTER})`,
        remainingAfter,
      };
    }
    return { abort: false, remainingAfter };
  }
  return { abort: false };
}

export function readOddsCacheFile(dataRoot: string): OddsCacheFile | undefined {
  const p = path.join(dataRoot, "odds-cache.json");
  if (!fs.existsSync(p)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as OddsCacheFile;
  } catch {
    return undefined;
  }
}

/** Known remaining from env override (BACKFILL_CREDITS_REMAINING) and odds-cache.json. */
export function resolveBackfillCreditsRemaining(
  dataRoot: string,
  envOverride?: string
): number | undefined {
  let fromEnv: number | undefined;
  const raw = (envOverride && envOverride.trim()) || process.env.BACKFILL_CREDITS_REMAINING?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n)) fromEnv = n;
  }
  if (fromEnv != null) return fromEnv;
  const cache = readOddsCacheFile(dataRoot);
  return cache?.creditsRemaining;
}

export function formatBackfillCreditEstimateLog(input: {
  games: number;
  regions: string[];
  markets: readonly string[];
  estimate: number;
  maxCredits: number;
  creditsRemaining?: number;
}): string {
  return (
    `backfill credit estimate: games=${input.games} × markets=${input.markets.length} × regions=${input.regions.length} × ${BACKFILL_CREDITS_PER_CALL} = ${input.estimate} (cap ${input.maxCredits})` +
    (input.creditsRemaining != null ? ` · remaining≈${input.creditsRemaining}` : "")
  );
}