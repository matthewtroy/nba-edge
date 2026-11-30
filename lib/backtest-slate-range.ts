import { resolveBackfillRange } from "./backfill-history-range.js";
import { historyOddsExists } from "./history-odds-map.js";
import { tryFromDataBranch } from "./backtest-data-read.js";

/** Scored offline backtest window: 2026-11-12 … 2026-11-29 (17 slates with history odds; 11-27 skipped). */
export const BACKTEST_17_FROM = "2026-11-12";
export const BACKTEST_17_TO = "2026-11-29";

export function backtest17SlateDates(dataRoot: string): string[] {
  const range = resolveBackfillRange({ from: BACKTEST_17_FROM, to: BACKTEST_17_TO });
  if ("error" in range) return [];
  return range.dates.filter(
    (d) =>
      historyOddsExists(dataRoot, d) ||
      tryFromDataBranch(`public/data/history/${d}/odds.json`) != null
  );
}