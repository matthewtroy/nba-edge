#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { runAngleDiscoveryAnalysis } from "../lib/angle-discovery-analysis.js";
import { formatAngleDiscoveryMarkdown } from "../lib/angle-discovery-report-md.js";
import { BACKTEST_REPO_ROOT } from "../lib/backtest-data-read.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(BACKTEST_REPO_ROOT, "public/data");

function main(): void {
  const report = runAngleDiscoveryAnalysis(dataRoot);
  const md = formatAngleDiscoveryMarkdown(report);
  const outDir = path.join(ROOT, "evidence");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "angle-discovery.md");
  fs.writeFileSync(outPath, md);
  console.log(
    `angle-discovery: ${report.totalFamilies} families, ${report.candidates.length} candidates, ${outPath}`
  );
}

main();