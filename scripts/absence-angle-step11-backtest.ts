#!/usr/bin/env npx tsx
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import { runAbsenceAngleStep11Backtest } from "../lib/absence-angle-step11-backtest.js";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(ROOT, "public/data");

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const { rows, slateDates } = runAbsenceAngleStep11Backtest({
    dataRoot,
    baselineBuckets: [],
  });
  console.log(`Slates scored: ${slateDates.length} (${slateDates[0]} … ${slateDates[slateDates.length - 1]})`);
  console.log(
    JSON.stringify(
      {
        rows: rows.map((r) => ({
          ...r,
          hitRate: +r.hitRate.toFixed(4),
          impliedFromPrice: +r.impliedFromPrice.toFixed(4),
          roi: +r.roi.toFixed(4),
        })),
      },
      null,
      2
    )
  );
  for (const r of rows) {
    console.log(
      `${r.label}: legs=${r.legs} hits=${r.hits} HR=${fmtPct(r.hitRate)} implied=${fmtPct(r.impliedFromPrice)} ROI=${fmtPct(r.roi)}`
    );
  }
}

main();