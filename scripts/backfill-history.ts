#!/usr/bin/env npx tsx
/**
 * Historical Odds API backfill + optional auto backtest.
 * Env: ODDS_API_KEY, BACKFILL_HISTORY_FROM, BACKFILL_HISTORY_TO (optional)
 */
import path from "path";
import { fileURLToPath } from "url";
import { fetchScoreboard } from "./fetch/espn.js";
import { loadOddsApiKey } from "./lib/env.js";
import {
  BACKFILL_HISTORICAL_MARKETS,
  fetchHistoricalJson,
  parseBackfillRegions,
} from "../lib/historical-odds-request.js";
import {
  estimateBackfillCredits,
  evaluateBackfillCreditGuard,
  formatBackfillCreditEstimateLog,
  parseBackfillMaxCredits,
  resolveBackfillCreditsRemaining,
} from "../lib/backfill-credit-guard.js";
import { resolveBackfillRange } from "../lib/backfill-history-range.js";
import { countBackfillGamesToPull, runHistoryBackfill } from "../lib/backfill-history-run.js";
import { persistBacktestResults, runBacktestHistory } from "../lib/backtest-history.js";
import { buildHistoryOddsForRange } from "../lib/history-build-run.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

async function main(): Promise<void> {
  const from =
    process.env.BACKFILL_HISTORY_FROM?.trim() ||
    readArg("from") ||
    "";
  const to =
    process.env.BACKFILL_HISTORY_TO?.trim() ||
    readArg("to") ||
    undefined;
  if (!from) {
    console.error("backfill-history: set BACKFILL_HISTORY_FROM or --from YYYY-MM-DD");
    process.exit(2);
  }
  const apiKey = loadOddsApiKey(root);
  if (!apiKey) {
    console.error("backfill-history: ODDS_API_KEY missing");
    process.exit(2);
  }

  const range = resolveBackfillRange({ from, to });
  if ("error" in range) {
    console.error(`backfill-history: ${range.error}`);
    process.exit(2);
  }
  const regions = parseBackfillRegions();
  const games = await countBackfillGamesToPull({
    dataRoot,
    dates: range.dates,
    fetchScoreboard,
  });
  const estimate = estimateBackfillCredits(games, regions);
  const maxCredits = parseBackfillMaxCredits();
  const creditsRemaining = resolveBackfillCreditsRemaining(dataRoot);
  console.log(
    formatBackfillCreditEstimateLog({
      games,
      regions,
      markets: BACKFILL_HISTORICAL_MARKETS,
      estimate,
      maxCredits,
      creditsRemaining,
    })
  );
  const dryRun =
    process.env.BACKFILL_DRY_RUN === "1" ||
    process.env.BACKFILL_DRY_RUN === "true" ||
    readArg("dry-run") === "true";

  if (!dryRun) {
    const guard = evaluateBackfillCreditGuard({ estimate, maxCredits, creditsRemaining });
    if (guard.abort) {
      console.error(`backfill-history: ABORT — ${guard.reason}`);
      process.exit(2);
    }
  } else {
    console.log(
      `backfill-history: DRY RUN — ${range.dates.length} slate day(s); events list only (~1 credit/day), no odds fetch`
    );
  }

  const report = await runHistoryBackfill({
    dataRoot,
    apiKey,
    from,
    to,
    dryRun,
    deps: {
      fetchScoreboard,
      fetchJson: fetchHistoricalJson,
    },
  });
  console.log(
    `backfill-history: ${report.from}→${report.to} · days=${report.days.length} · credits≈${report.totalCreditsUsed}`
  );
  for (const d of report.days) {
    console.log(
      `  ${d.date}: skipped=${d.skipped} games=${d.games} credits=${d.creditsUsed}` +
        (d.stoppedLowCredits ? " STOP(low credits)" : "") +
        (d.stoppedEmptyMajority ? " STOP(empty majority)" : "") +
        (d.auPricedLegs != null ? ` auLegs=${d.auPricedLegs} usLegs=${d.usPricedLegs ?? 0}` : "")
    );
  }

  if (report.deniedHistoricalAccess) {
    console.error(
      "backfill-history: historical Odds API access denied — injuries may be written but backtest/runtime auto-enable skipped"
    );
  }

  if (!dryRun) {
    const histBuild = buildHistoryOddsForRange({
      dataRoot,
      from: report.from,
      to: report.to,
    });
    const wrote = histBuild.days.filter((d) => d.wroteOdds).length;
    if (wrote) console.log(`history-build: merged archives → odds.json on ${wrote} slate day(s)`);
  }

  const skipBacktest =
    dryRun ||
    process.env.BACKFILL_SKIP_BACKTEST === "1" ||
    report.deniedHistoricalAccess === true;
  if (!skipBacktest) {
    const backtest = runBacktestHistory({ from: report.from, to: report.to, dataRoot });
    const paths = persistBacktestResults(dataRoot, backtest);
    console.log(
      `backtest: experimentalCard=${backtest.decision.experimentalCard} · ${paths.reportPath}`
    );
    if (backtest.decision.reason) console.log(`backtest decision: ${backtest.decision.reason}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});