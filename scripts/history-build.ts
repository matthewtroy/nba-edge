#!/usr/bin/env npx tsx
/**
 * Build history/<date>/odds.json from odds-archive gzips (no Odds API).
 */
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import { fetchScoreboard } from "./fetch/espn.js";
import { resolveBackfillRange } from "../lib/backfill-history-range.js";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import { buildHistoryOddsForRange, loadEspnSlateGames } from "../lib/history-build-run.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

async function main(): Promise<void> {
  const from = process.env.HISTORY_BUILD_FROM?.trim() || readArg("from") || "";
  const to = process.env.HISTORY_BUILD_TO?.trim() || readArg("to") || undefined;
  const force = readArg("force") === "true";
  if (!from) {
    console.error("history-build: set HISTORY_BUILD_FROM or --from YYYY-MM-DD");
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
    console.log(`history-build: restored ${restored.length} file(s) from origin/data`);
  }

  const range = resolveBackfillRange({ from, to });
  if ("error" in range) {
    console.error(`history-build: ${range.error}`);
    process.exit(2);
  }

  const gamesByDate: Record<string, import("../lib/types.js").SlateGame[]> = {};
  for (const date of range.dates) {
    gamesByDate[date] = await loadEspnSlateGames(date, fetchScoreboard);
  }

  const report = buildHistoryOddsForRange({
    dataRoot,
    from,
    to,
    gamesByDate,
    force,
  });

  console.log(`history-build: ${report.from}→${report.to}`);
  for (const d of report.days) {
    console.log(
      `  ${d.date}: archives=${d.archives} espnGames=${d.slateGames} pricedKeys=${d.pricedKeys}` +
        (d.wroteOdds ? " wrote odds.json" : d.skippedExisting ? " skip(existing)" : " no-op")
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});