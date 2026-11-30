#!/usr/bin/env npx tsx
/**
 * Offline LIVE vs EXPERIMENTAL backtest using published prices (origin/data).
 * Does not call Odds API. Writes local evidence only — do not commit public/data.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { runBacktestHistory } from "../lib/backtest-history.js";
import type { BacktestArmMetrics } from "../lib/backtest-file.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { historyLegsFromData } from "../lib/model-calibration-offline.js";
import { runBacktestPlacebos } from "../lib/backtest-placebo.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

const DEFAULT_DATES = ["2026-11-25", "2026-11-26", "2026-11-28", "2026-11-30"];

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

function armTableRow(m: BacktestArmMetrics): string {
  const b = m.buckets;
  return [
    m.label.padEnd(14),
    `official ${m.officialBets} bets ${m.officialPnlUnits >= 0 ? "+" : ""}${m.officialPnlUnits.toFixed(2)}u`,
    `value ${m.valueLegSample} legs ROI ${m.valueLegRoi >= 0 ? "+" : ""}${m.valueLegRoi.toFixed(3)}`,
    `unpriced excl ${m.unpricedExcluded}`,
    `card legs ${b.officialCard.legs}`,
    `all picks ${b.allPicks.legs}`,
    `MAE ${m.maeOverall.toFixed(2)}/${m.maeBeneficiaries.toFixed(2)}`,
  ].join(" · ");
}

async function main(): Promise<void> {
  const datesArg = readArg("dates") ?? process.env.BACKTEST_OFFLINE_DATES;
  const dates = datesArg
    ? datesArg.split(",").map((d) => d.trim()).filter(Boolean)
  : DEFAULT_DATES;
  if (!dates.length) {
    console.error("backtest-offline: no dates");
    process.exit(2);
  }
  const from = dates[0]!;
  const to = dates[dates.length - 1]!;
  const report = runBacktestHistory({
    from,
    to,
    dataRoot,
    slateDates: dates,
    now: new Date(`${to}T12:00:00Z`),
  });

  let historyLegs: import("../lib/types.js").HistoryLeg[] = [];
  try {
    historyLegs = historyLegsFromData();
  } catch {
    const hp = path.join(dataRoot, "history.json");
    if (fs.existsSync(hp)) {
      historyLegs = (JSON.parse(fs.readFileSync(hp, "utf8")) as { legs: typeof historyLegs }).legs;
    }
  }
  const cache = loadGameLogCache(dataRoot);
  const { suite, baselineBuckets } = runBacktestPlacebos({
    dates,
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

  const outEvidence = path.join(dataRoot, "evidence", `backtest-${from}-${to}.json`);
  fs.mkdirSync(path.dirname(outEvidence), { recursive: true });
  fs.writeFileSync(outEvidence, JSON.stringify(report, null, 2));

  const storePath =
    "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/backtest-offline-4slate.json";
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, JSON.stringify(report, null, 2));

  console.log(`backtest-offline ${from}→${to} slates=${report.slates.join(",")}`);
  console.log(armTableRow(report.live));
  console.log(armTableRow(report.experimental));
  console.log(
    `decision experimentalCard=${report.decision.experimentalCard}` +
      (report.decision.reason ? ` · ${report.decision.reason}` : "")
  );
  console.log(
    `coverage ${((report.decision.oddsCoveragePct ?? 0) * 100).toFixed(0)}% · armsDiffer=${report.decision.armsDiffer}`
  );
  console.log(`wrote ${outEvidence}`);
  console.log(`wrote ${storePath}`);
  if (!suite.pass) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});