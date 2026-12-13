#!/usr/bin/env tsx
/**
 * Backfill public/data/settled-legs/*.jsonl from slate picks + game-log-cache (+ history join).
 * Data branch only — run with restored public/data (no Odds API).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { HistoryLeg, PickLeg, PlayerGameLog } from "../lib/types.js";
import { coalescePts } from "../lib/types.js";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import { SLATE_FOLDER_PATTERN } from "../lib/slate-retention.js";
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
import type { BoxLine } from "./espn-parse.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataRoot = path.join(rootDir, "public/data");
const settledDir = path.join(dataRoot, "settled-legs");

function hasPublishedPrice(leg: PickLeg): boolean {
  return (
    (leg.bestPrice != null && leg.bestPrice > 1) ||
    Object.values(leg.bookiePrices ?? {}).some((v) => v > 1)
  );
}

function boxFromLog(playerId: string, log: PlayerGameLog): BoxLine {
  return {
    playerId,
    minutes: log.minutes,
    pts: coalescePts(log.pts),
    reb: log.reb,
    ast: log.ast,
    threes: log.threes,
    q1: {
      pts: log.q1Pts ?? 0,
      reb: log.q1Reb ?? 0,
      ast: log.q1Ast ?? 0,
    },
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

function main(): void {
  const fresh = process.argv.includes("--fresh");
  restorePersistedDataFromBranch(rootDir);
  const cache = JSON.parse(
    fs.readFileSync(path.join(dataRoot, "game-log-cache.json"), "utf8")
  ) as GameLogCacheFile;

  if (fresh && fs.existsSync(settledDir)) {
    fs.rmSync(settledDir, { recursive: true, force: true });
  }

  const recordedAt = new Date().toISOString();
  const keys = new Set<string>();
  const all: SettledLegRecord[] = [];

  const slateDirs = fs
    .readdirSync(dataRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SLATE_FOLDER_PATTERN.test(d.name))
    .map((d) => d.name)
    .sort();

  for (const slateDate of slateDirs) {
    const picksPath = path.join(dataRoot, slateDate, "picks.json");
    if (!fs.existsSync(picksPath)) continue;
    const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[];
    for (const pick of picks) {
      if (!hasPublishedPrice(pick)) continue;
      const graded = gradeFromCache(pick, slateDate, cache);
      const row = graded ? settledLegRecordFromGraded(graded, pick, recordedAt) : null;
      if (!row || row.result === undefined) continue;
      const key = settledLegDedupeKey(row);
      if (keys.has(key)) continue;
      keys.add(key);
      all.push(row);
    }
  }

  const historyPath = path.join(dataRoot, "history.json");
  if (fs.existsSync(historyPath)) {
    const history = JSON.parse(fs.readFileSync(historyPath, "utf8")) as { legs: HistoryLeg[] };
    const picksCache = new Map<string, PickLeg[]>();
    for (const date of slateDirs) {
      const p = path.join(dataRoot, date, "picks.json");
      if (fs.existsSync(p)) picksCache.set(date, JSON.parse(fs.readFileSync(p, "utf8")) as PickLeg[]);
    }
    for (const h of history.legs) {
      if (!h.date?.startsWith("2026-")) continue;
      if (!h.market || h.line == null || !h.result) continue;
      if (h.result === "pending" || h.result === "partial") continue;
      const picks = picksCache.get(h.date);
      const pick = picks?.find((p) => p.id === h.id);
      if (!pick || !hasPublishedPrice(pick)) continue;
      const graded = gradeFromCache(pick, h.date, cache);
      const row = graded ? settledLegRecordFromGraded(graded, pick, recordedAt) : null;
      if (!row) continue;
      const key = settledLegDedupeKey(row);
      if (keys.has(key)) continue;
      keys.add(key);
      all.push(row);
    }
  }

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

  console.log(
    `backfill-settled-legs: ${all.length} legs · ${byMonth.size} month file(s) · fitted ${cal.legCount}`
  );
  console.log(formatSettledCalibrationTable(cal.table));
}

main();