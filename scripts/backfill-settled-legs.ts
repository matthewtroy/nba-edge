#!/usr/bin/env tsx
/**
 * Backfill public/data/settled-legs/*.jsonl from slate picks + game-log-cache (+ history join).
 * Data branch only — run with restored public/data (no Odds API).
 */
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { PickLeg, PlayerGameLog } from "../lib/types.js";
import { coalescePts } from "../lib/types.js";
import {
  listAllSlateFoldersOnDataRef,
  resolveDataGitRef,
  restorePersistedDataFromBranch,
} from "../lib/restore-data-branch.js";
import { gradePickLeg } from "../lib/graded-leg.js";
import {
  settledLegDedupeKey,
  settledLegRecordFromGraded,
  type SettledLegRecord,
} from "../lib/settled-leg-record.js";
import {
  fitSettledLegCalibration,
  formatSettledCalibrationTable,
  writeCalibrationLatestFile,
} from "../lib/settled-leg-calibration.js";
import {
  formatCalibrationValidateReport,
  validateSettledCalibrationAgainstReference,
} from "../lib/settled-leg-calibration-validate.js";
import { rungBucketForLegMainLine } from "../lib/rung-bucket.js";
import type { BoxLine } from "./espn-parse.js";
import { trustedBoxQ1FromLog } from "../lib/q1-game-log-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataRoot = path.join(rootDir, "public/data");
const settledDir = path.join(dataRoot, "settled-legs");

const DEFAULT_FROM = "2026-11-25";
const DEFAULT_TO = "2026-12-12";
const BACKFILL_MARKETS = new Set<PickLeg["market"]>(["pts", "reb", "ast", "3pm"]);

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1]!;
}

function hasPublishedPrice(leg: PickLeg): boolean {
  return (
    (leg.bestPrice != null && leg.bestPrice > 1) ||
    Object.values(leg.bookiePrices ?? {}).some((v) => v > 1)
  );
}

function gitShowJson<T>(dataRef: string, rel: string): T | null {
  try {
    const raw = execFileSync("git", ["show", `${dataRef}:${rel}`], {
      cwd: rootDir,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function loadPicksForSlate(dataRef: string | null, slateDate: string): PickLeg[] | null {
  const local = path.join(dataRoot, slateDate, "picks.json");
  if (fs.existsSync(local)) {
    try {
      return JSON.parse(fs.readFileSync(local, "utf8")) as PickLeg[];
    } catch {
      /* fall through */
    }
  }
  if (!dataRef) return null;
  return gitShowJson<PickLeg[]>(dataRef, `public/data/${slateDate}/picks.json`);
}

function boxFromLog(playerId: string, log: PlayerGameLog): BoxLine {
  const q1 = trustedBoxQ1FromLog(log);
  return {
    playerId,
    minutes: log.minutes,
    pts: coalescePts(log.pts),
    reb: log.reb,
    ast: log.ast,
    threes: log.threes,
    ...(q1 ? { q1 } : {}),
  };
}

function gradeFromCache(
  pick: PickLeg,
  slateDate: string,
  cache: GameLogCacheFile
): ReturnType<typeof gradePickLeg> {
  const entry = cache[pick.playerId];
  const log = entry?.logs?.find((g) => g.gameId === pick.gameId);
  if (!log) return null;
  return gradePickLeg(pick, slateDate, boxFromLog(pick.playerId, log));
}

export function collectSettledLegsFromPicks(opts: {
  cache: GameLogCacheFile;
  dataRef: string | null;
  from: string;
  to: string;
}): { legs: SettledLegRecord[]; bySlate: Map<string, number> } {
  const slateDates = (opts.dataRef
    ? listAllSlateFoldersOnDataRef(rootDir, opts.dataRef)
    : fs
        .readdirSync(dataRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
        .map((d) => d.name)
        .sort()
  ).filter((d) => d >= opts.from && d <= opts.to);

  const keys = new Set<string>();
  const all: SettledLegRecord[] = [];
  const bySlate = new Map<string, number>();
  const recordedAt = new Date().toISOString();

  for (const slateDate of slateDates) {
    const picks = loadPicksForSlate(opts.dataRef, slateDate);
    if (!picks?.length) continue;
    let slateCount = 0;
    for (const pick of picks) {
      if (!BACKFILL_MARKETS.has(pick.market) || !hasPublishedPrice(pick)) continue;
      const graded = gradeFromCache(pick, slateDate, opts.cache);
      if (!graded || graded.result === "void" || graded.result === "pending") continue;
      const row = settledLegRecordFromGraded(graded, pick, recordedAt, {
        rungBucket: rungBucketForLegMainLine(pick, picks),
      });
      if (!row || row.result === "void") continue;
      const key = settledLegDedupeKey(row);
      if (keys.has(key)) continue;
      keys.add(key);
      all.push(row);
      slateCount++;
    }
    if (slateCount) bySlate.set(slateDate, slateCount);
  }

  return { legs: all, bySlate };
}

function main(): void {
  const fresh = process.argv.includes("--fresh");
  const from = argValue("--from") ?? DEFAULT_FROM;
  const to = argValue("--to") ?? DEFAULT_TO;

  restorePersistedDataFromBranch(rootDir);
  const dataRef = resolveDataGitRef(rootDir);
  const cache = JSON.parse(
    fs.readFileSync(path.join(dataRoot, "game-log-cache.json"), "utf8")
  ) as GameLogCacheFile;

  if (fresh && fs.existsSync(settledDir)) {
    fs.rmSync(settledDir, { recursive: true, force: true });
  }

  const { legs: all, bySlate } = collectSettledLegsFromPicks({
    cache,
    dataRef,
    from,
    to,
  });

  const byMonth = new Map<string, SettledLegRecord[]>();
  for (const row of all) {
    const month = `${row.slateDate.slice(0, 7)}.jsonl`;
    const arr = byMonth.get(month) ?? [];
    arr.push(row);
    byMonth.set(month, arr);
  }

  fs.mkdirSync(settledDir, { recursive: true });
  for (const [month, rows] of byMonth) {
    const body = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
    fs.writeFileSync(path.join(settledDir, month), body, "utf8");
  }

  const cal = fitSettledLegCalibration(all);
  writeCalibrationLatestFile(rootDir, cal);

  const validation = validateSettledCalibrationAgainstReference(all, cal.table);

  console.log(
    `backfill-settled-legs: ${all.length} legs · ${bySlate.size} slate(s) · ${byMonth.size} month file(s) · fitted ${cal.legCount}`
  );
  if (cal.disabledReason) {
    console.warn(cal.disabledReason);
  }
  console.log("legs by slate:");
  for (const [d, n] of [...bySlate.entries()].sort()) {
    console.log(`  ${d}: ${n}`);
  }
  console.log(formatSettledCalibrationTable(cal.table));
  console.log("\nvalidation vs reference (±2pp):");
  console.log(formatCalibrationValidateReport(validation.rows));
  console.log(validation.allOk ? "validation: PASS" : "validation: CHECK (see table)");

  if (all.length < 5000) {
    console.warn(
      `backfill-settled-legs: expected >=5000 settled legs in ${from}..${to} (have ${all.length})`
    );
  }
}

main();