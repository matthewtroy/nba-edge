import { resolveBackfillRange } from "./backfill-history-range.js";
import { historyOddsExists } from "./history-odds-map.js";
import { tryFromDataBranch } from "./backtest-data-read.js";

/** Full-season offline backtest window (season open … 2026-11-29; slates without history odds omitted). */
export const BACKTEST_FULL_FROM = "2026-10-21";
export const BACKTEST_FULL_TO = "2026-11-29";

/** @deprecated use BACKTEST_FULL_* — kept for scripts named 17-slate */
export const BACKTEST_17_FROM = BACKTEST_FULL_FROM;
export const BACKTEST_17_TO = BACKTEST_FULL_TO;

export function backtest17SlateDates(dataRoot: string): string[] {
  const range = resolveBackfillRange({ from: BACKTEST_FULL_FROM, to: BACKTEST_FULL_TO });
  if ("error" in range) return [];
  return range.dates.filter(
    (d) =>
      historyOddsExists(dataRoot, d) ||
      tryFromDataBranch(`public/data/history/${d}/odds.json`) != null
  );
}