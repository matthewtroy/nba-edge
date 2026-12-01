import fs from "fs";
import path from "path";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { BACKTEST_REPO_ROOT, tryFromDataBranch } from "./backtest-data-read.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { normalizeHistoryOddsMap } from "./history-odds-quote.js";

export type SerializableOddsMap = Record<string, Record<string, HistoryOddsQuote>>;

export function oddsMapToSerializable(
  all: Map<string, Record<string, HistoryOddsQuote>>
): SerializableOddsMap {
  const out: SerializableOddsMap = {};
  for (const [k, v] of all) out[k] = { ...v };
  return out;
}

export function oddsMapFromSerializable(raw: SerializableOddsMap): Map<string, Record<string, HistoryOddsQuote>> {
  return normalizeHistoryOddsMap(raw);
}

export function historyOddsRelPath(dateYmd: string): string {
  return path.join("history", dateYmd, "odds.json");
}

export function historyOddsAbsPath(dataRoot: string, dateYmd: string): string {
  return path.join(dataRoot, historyOddsRelPath(dateYmd));
}

export function historyOddsExists(dataRoot: string, dateYmd: string): boolean {
  if (fs.existsSync(historyOddsAbsPath(dataRoot, dateYmd))) return true;
  const repoData = path.join(BACKTEST_REPO_ROOT, "public/data");
  if (path.resolve(dataRoot) !== path.resolve(repoData)) return false;
  return tryFromDataBranch(`public/data/history/${dateYmd}/odds.json`) != null;
}

export function readHistoryOddsMap(
  dataRoot: string,
  dateYmd: string
): Map<string, Record<string, HistoryOddsQuote>> | null {
  const p = historyOddsAbsPath(dataRoot, dateYmd);
  if (!fs.existsSync(p)) {
    const branch = tryFromDataBranch(`public/data/history/${dateYmd}/odds.json`);
    if (!branch) return null;
    try {
      const raw = JSON.parse(branch) as SerializableOddsMap;
      return oddsMapFromSerializable(raw);
    } catch {
      return null;
    }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as SerializableOddsMap;
    return oddsMapFromSerializable(raw);
  } catch {
    return null;
  }
}

export function writeHistoryOddsMap(
  dataRoot: string,
  dateYmd: string,
  all: Map<string, Record<string, HistoryOddsQuote>>
): string {
  const file = historyOddsAbsPath(dataRoot, dateYmd);
  atomicWriteJsonSync(file, oddsMapToSerializable(all));
  return file;
}

export function historyInjuriesAbsPath(dataRoot: string, dateYmd: string): string {
  return path.join(dataRoot, "history", dateYmd, "injuries.json");
}

export function readHistoryInjuries<T>(dataRoot: string, dateYmd: string): T | null {
  const p = historyInjuriesAbsPath(dataRoot, dateYmd);
  if (!fs.existsSync(p)) {
    const branch = tryFromDataBranch(`public/data/history/${dateYmd}/injuries.json`);
    if (!branch) return null;
    try {
      return JSON.parse(branch) as T;
    } catch {
      return null;
    }
  }
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

export function writeHistoryInjuries(dataRoot: string, dateYmd: string, rows: unknown): string {
  const file = historyInjuriesAbsPath(dataRoot, dateYmd);
  atomicWriteJsonSync(file, rows);
  return file;
}