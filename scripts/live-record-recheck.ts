#!/usr/bin/env tsx
/**
 * Re-score tracked value legs + official bets at exact-line prices (no Odds API).
 * Writes evidence to public/data/evidence/ on the data branch only.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import type { ResultsJson } from "../lib/results-types.js";
import {
  buildLiveRecordRecheck,
  liveRecordRecheckMarkdown,
} from "../lib/live-record-recheck.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataRoot = path.join(rootDir, "public/data");
const fixtureMode = process.argv.includes("--fixture");

async function main(): Promise<void> {
  if (!fixtureMode) {
    restorePersistedDataFromBranch(rootDir);
  }
  const resultsPath = path.join(dataRoot, "results.json");
  if (!fs.existsSync(resultsPath)) {
    console.error("missing results.json");
    process.exit(1);
  }
  const results = JSON.parse(fs.readFileSync(resultsPath, "utf8")) as ResultsJson;
  const report = buildLiveRecordRecheck(dataRoot, results);
  const evidenceDir = path.join(dataRoot, "evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(
    path.join(evidenceDir, "live-record-recheck.json"),
    JSON.stringify(report, null, 2)
  );
  fs.writeFileSync(
    path.join(evidenceDir, "live-record-recheck.md"),
    liveRecordRecheckMarkdown(report)
  );
  console.log(
    `live-record-recheck: recorded ${report.recorded.combinedTotal.toFixed(2)}u · exact-line ${report.exactLine.combinedTotal.toFixed(2)}u · Δ ${report.profitDiffTotal.toFixed(2)}u`
  );
  if (report.adminNote) console.log(report.adminNote);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});