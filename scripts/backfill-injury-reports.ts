#!/usr/bin/env npx tsx
/**
 * Backfill archived NBA injury PDFs onto the data branch (history/<slate>/injury-reports/).
 * No Odds API. Does not touch official-card commits.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import { backtest17SlateDates } from "../lib/backtest-slate-range.js";
import { readHistorySlate } from "../lib/history-slate.js";
import { tryFromDataBranch } from "../lib/backtest-data-read.js";
import {
  etGameDatesForSlateBackfill,
} from "../lib/historical-injury-report-pit.js";
import {
  injuryReportSlotsForEtDates,
  urlsForInjurySlot,
} from "../lib/historical-injury-report-slots.js";
import {
  injuryReportAbsPath,
  writeInjuryReportFile,
  type HistoricalInjuryReportFile,
} from "../lib/historical-injury-report-store.js";
import { injuryReportTimeFromPdfUrl } from "../lib/injury-report-time.js";
import { parsePdfInjuries, fetchInjuryPdfAtUrl } from "./fetch/nba-pdf.js";
import type { SlateGame } from "../lib/types.js";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import { fetchRoster } from "./fetch/espn.js";
import { normalizePlayerName } from "../lib/player-names.js";
import {
  writeSlateRosterIndex,
  type SlateRosterPlayer,
} from "../lib/historical-injury-roster-index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

function loadSlateGames(slateYmd: string): SlateGame[] {
  const local = readHistorySlate(dataRoot, slateYmd);
  if (local?.length) return local;
  const branch = tryFromDataBranch(`public/data/history/${slateYmd}/slate.json`);
  if (!branch) return [];
  try {
    return JSON.parse(branch) as SlateGame[];
  } catch {
    return [];
  }
}

async function buildRosterIndex(games: SlateGame[]): Promise<SlateRosterPlayer[]> {
  const players: SlateRosterPlayer[] = [];
  const teamIds = [...new Set(games.flatMap((g) => [g.homeTeamId, g.awayTeamId]))];
  const teamName = new Map<string, string>();
  for (const g of games) {
    teamName.set(g.homeTeamId, g.homeTeam);
    teamName.set(g.awayTeamId, g.awayTeam);
  }
  for (const tid of teamIds) {
    try {
      const raw = (await fetchRoster(tid)) as {
        athletes?: { id?: string; displayName?: string; fullName?: string }[];
      };
      for (const a of raw.athletes ?? []) {
        const name = a.displayName ?? a.fullName ?? "";
        const id = a.id ?? "";
        if (!name || !id) continue;
        players.push({
          teamId: tid,
          teamName: teamName.get(tid) ?? "",
          playerId: id,
          playerName: name,
        });
      }
    } catch (e) {
      console.warn(`roster ${tid}:`, e instanceof Error ? e.message : e);
    }
  }
  return players;
}

async function backfillSlate(slateYmd: string, dryRun: boolean): Promise<{
  slate: string;
  attempted: number;
  saved: number;
  skippedExisting: number;
  notFound: number;
}> {
  const games = loadSlateGames(slateYmd);
  if (!games.length) {
    console.warn(`backfill injuries ${slateYmd}: no history slate`);
    return { slate: slateYmd, attempted: 0, saved: 0, skippedExisting: 0, notFound: 0 };
  }
  if (!dryRun) {
    const rosterIdx = await buildRosterIndex(games);
    if (rosterIdx.length) {
      writeSlateRosterIndex(dataRoot, slateYmd, rosterIdx);
      console.log(`backfill injuries ${slateYmd}: roster-index ${rosterIdx.length} players`);
    }
  }

  const etDates = etGameDatesForSlateBackfill(slateYmd, games);
  const slots = injuryReportSlotsForEtDates(etDates);
  let attempted = 0;
  let saved = 0;
  let skippedExisting = 0;
  let notFound = 0;

  for (const slot of slots) {
    const urls = urlsForInjurySlot(slot);
    for (const url of urls) {
      const reportTime = injuryReportTimeFromPdfUrl(url);
      if (!reportTime) continue;
      const outPath = injuryReportAbsPath(dataRoot, slateYmd, reportTime);
      if (fs.existsSync(outPath)) {
        skippedExisting += 1;
        break;
      }
      attempted += 1;
      if (dryRun) continue;

      const outcome = await fetchInjuryPdfAtUrl(url);
      if (!outcome.ok) {
        const last = outcome.tryLog[outcome.tryLog.length - 1];
        if (last?.status === 404 || last?.status === 0) notFound += 1;
        continue;
      }

      const players = parsePdfInjuries(outcome.result.text);
      const file: HistoricalInjuryReportFile = {
        reportTime: injuryReportTimeFromPdfUrl(outcome.result.url) ?? reportTime,
        url: outcome.result.url,
        players,
        fetchedAt: new Date().toISOString(),
        playersParsed: players.length,
      };
      writeInjuryReportFile(dataRoot, slateYmd, file);
      saved += 1;
      console.log(`backfill injuries ${slateYmd}: saved ${file.reportTime} (${players.length} players)`);
      break;
    }
    if (attempted % 40 === 0 && attempted > 0) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  return { slate: slateYmd, attempted, saved, skippedExisting, notFound };
}

function pushDataBranch(maxRebase = 3): void {
  const relFiles = execFileSync(
    "git",
    ["status", "--porcelain", "public/data/history"],
    { cwd: root, encoding: "utf8" }
  ).trim();
  if (!relFiles) {
    console.log("backfill injuries: no data changes to push");
    return;
  }
  execFileSync("bash", ["scripts/persist-data-branch.sh"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env },
  });
  for (let i = 0; i < maxRebase; i++) {
    try {
      execFileSync("git", ["fetch", "origin", "data"], { cwd: root, stdio: "ignore" });
    } catch {
      break;
    }
  }
}

async function main(): Promise<void> {
  const from = readArg("from") ?? process.env.INJURY_BACKFILL_FROM;
  const to = readArg("to") ?? process.env.INJURY_BACKFILL_TO;
  const dryRun =
    process.env.INJURY_BACKFILL_DRY_RUN === "1" || process.argv.includes("--dry-run");
  const skipPush = process.argv.includes("--no-push");

  restorePersistedDataFromBranch(root, { requireWhenDataBranch: false });

  let slates: string[];
  if (from) {
    const range = backtest17SlateDates(dataRoot).filter((d) => d >= from && (!to || d <= to));
    slates = range.length ? range : backtest17SlateDates(dataRoot);
  } else {
    slates = backtest17SlateDates(dataRoot);
  }

  console.log(`backfill injuries: ${slates.length} slates${dryRun ? " (dry-run)" : ""}`);
  const reports: Awaited<ReturnType<typeof backfillSlate>>[] = [];
  for (const slate of slates) {
    reports.push(await backfillSlate(slate, dryRun));
  }

  const totals = reports.reduce(
    (a, r) => ({
      saved: a.saved + r.saved,
      attempted: a.attempted + r.attempted,
      skippedExisting: a.skippedExisting + r.skippedExisting,
      notFound: a.notFound + r.notFound,
    }),
    { saved: 0, attempted: 0, skippedExisting: 0, notFound: 0 }
  );
  console.log(
    `backfill injuries done: saved=${totals.saved} attempted=${totals.attempted} existing=${totals.skippedExisting} miss=${totals.notFound}`
  );

  if (!dryRun && !skipPush && totals.saved > 0) {
    pushDataBranch(3);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});