#!/usr/bin/env npx tsx
/**
 * Historical Odds API probe (≤~21 credits). Env: ODDS_API_KEY, HISTORY_PROBE_DATE or --date YYYY-MM-DD
 */
import path from "path";
import { fileURLToPath } from "url";
import { fetchHistoricalJson } from "../lib/historical-odds-request.js";
import {
  formatHistoryProbeLogLines,
  runHistoryProbe,
  writeHistoryProbeFile,
} from "../lib/history-probe.js";
import { loadOddsApiKey } from "./lib/env.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

async function main(): Promise<void> {
  const date =
    process.env.HISTORY_PROBE_DATE?.trim() ||
    readArg("date") ||
    "";
  if (!date) {
    console.error("history-probe: set HISTORY_PROBE_DATE or --date YYYY-MM-DD");
    process.exit(2);
  }
  const apiKey = loadOddsApiKey(root);
  if (!apiKey) {
    console.error("history-probe: ODDS_API_KEY missing");
    process.exit(2);
  }
  const probe = await runHistoryProbe({
    apiKey,
    dateYmd: date,
    deps: { fetchJson: fetchHistoricalJson },
  });
  const written = writeHistoryProbeFile(dataRoot, probe);
  for (const line of formatHistoryProbeLogLines(probe)) {
    console.log(line);
  }
  console.log(
    `history-probe: wrote ${written} · events=${probe.stepA.eventCount} · credits last=${probe.stepB?.us.credits.last ?? probe.stepA.credits.last ?? "?"}`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});