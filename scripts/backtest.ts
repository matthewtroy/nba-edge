#!/usr/bin/env npx tsx
/**
 * LIVE vs EXPERIMENTAL backtest on history odds; persist to data branch (no Odds API).
 */
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import { fetchScoreboard } from "./fetch/espn.js";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import { resolveBackfillRange } from "../lib/backfill-history-range.js";
import { runBacktestHistory, persistBacktestResults } from "../lib/backtest-history.js";
import { buildHistoryOddsForRange, loadEspnSlateGames } from "../lib/history-build-run.js";
import { historyOddsExists } from "../lib/history-odds-map.js";
import type { BacktestArmMetrics } from "../lib/backtest-file.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { historyLegsFromData } from "../lib/model-calibration-offline.js";
import { runBacktestPlacebos } from "../lib/backtest-placebo.js";
import { slateDatesWithPicks } from "../lib/backtest-slate-dates.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

function armLine(m: BacktestArmMetrics): string {
  return [
    `${m.label}:`,
    `official ${m.officialBets} bets ${m.officialPnlUnits >= 0 ? "+" : ""}${m.officialPnlUnits.toFixed(2)}u`,
    `value ${m.valueLegSample} legs ROI ${m.valueLegRoi >= 0 ? "+" : ""}${m.valueLegRoi.toFixed(3)}`,
    `hr ${(m.valueLegHitRate * 100).toFixed(1)}%`,
    `unpriced excl ${m.unpricedExcluded}`,
  ].join(" ");
}

async function main(): Promise<void> {
  const from = process.env.BACKTEST_FROM?.trim() || readArg("from") || "";
  const to = process.env.BACKTEST_TO?.trim() || readArg("to") || undefined;
  const skipPersist = readArg("no-persist") === "true";
  if (!from) {
    console.error("backtest: set BACKTEST_FROM or --from YYYY-MM-DD");
    process.exit(2);
  }

  try {
    execFileSync("git", ["fetch", "origin", "+refs/heads/data:refs/heads/data"], {
      cwd: root,
      stdio: "pipe",
    });
  } catch {
  }
  const { restored } = restorePersistedDataFromBranch(root, { requireWhenDataBranch: false });
  if (restored.length) {
    console.log(`backtest: restored ${restored.length} file(s) from origin/data`);
  }

  const range = resolveBackfillRange({ from, to });
  if ("error" in range) {
    console.error(`backtest: ${range.error}`);
    process.exit(2);
  }

  const gamesByDate: Record<string, import("../lib/types.js").SlateGame[]> = {};
  for (const date of range.dates) {
    gamesByDate[date] = await loadEspnSlateGames(date, fetchScoreboard);
  }
  const build = buildHistoryOddsForRange({ dataRoot, from, to, gamesByDate });
  for (const d of build.days) {
    if (d.wroteOdds) {
      console.log(`history-build ${d.date}: wrote odds.json (${d.pricedKeys} priced keys)`);
    }
  }

  const report = runBacktestHistory({ from, to, dataRoot });
  let historyLegs: import("../lib/types.js").HistoryLeg[] = [];
  try {
    historyLegs = historyLegsFromData();
  } catch {
    /* optional local history.json */
  }
  const cache = loadGameLogCache(dataRoot);
  const placeboDates = slateDatesWithPicks(dataRoot, report.slates);
  if (!placeboDates.length) {
    console.warn("backtest: no slates with picks — skipping placebo suite");
    process.exit(0);
  }
  const { suite, baselineBuckets } = runBacktestPlacebos({
    dates: placeboDates,
    dataRoot,
    historyLegs,
    cache,
    liveArm: report.live,
  });
  report.placebos = suite;
  report.baselineBuckets = baselineBuckets;
  for (const c of suite.checks) {
    console.log(`placebo ${c.id}: ${c.pass ? "PASS" : "FAIL"} · ${c.detail}`);
  }
  if (!suite.pass) {
    console.error("backtest: placebo suite failed — refusing persist");
    process.exit(1);
  }
  const paths = persistBacktestResults(dataRoot, report);
  const scored = range.dates.filter((d) => historyOddsExists(dataRoot, d)).length;

  console.log(`backtest ${report.from}→${report.to} · slates=${range.dates.length} · scored=${scored}`);
  console.log(armLine(report.live));
  console.log(armLine(report.experimental));
  console.log(
    `coverage ${((report.decision.oddsCoveragePct ?? 0) * 100).toFixed(1)}% (${report.decision.gamesCovered}/${report.decision.gamesTotal} games)`
  );
  console.log(
    `decision experimentalCard=${report.decision.experimentalCard}` +
      (report.decision.reason ? ` · ${report.decision.reason}` : "") +
      ` · armsDiffer=${report.decision.armsDiffer}`
  );

  if (paths.insufficientHistoricalOdds) {
    console.warn(`backtest: insufficient historical odds — wrote status only`);
  } else if (paths.reportPath) {
    console.log(`backtest: wrote ${paths.reportPath}`);
  }

  if (!skipPersist) {
    execFileSync("bash", ["scripts/persist-data-branch.sh"], { cwd: root, stdio: "inherit" });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});