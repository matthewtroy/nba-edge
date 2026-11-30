import fs from "fs";
import path from "path";
import { atomicWriteJsonSync } from "./atomic-json.js";
import type { SlateGame } from "./types.js";
import { tryFromDataBranch } from "./backtest-data-read.js";

export function historySlateAbsPath(dataRoot: string, dateYmd: string): string {
  return path.join(dataRoot, "history", dateYmd, "slate.json");
}

export function readHistorySlate(dataRoot: string, dateYmd: string): SlateGame[] | null {
  const p = historySlateAbsPath(dataRoot, dateYmd);
  if (!fs.existsSync(p)) {
    const branch = tryFromDataBranch(`public/data/history/${dateYmd}/slate.json`);
    if (!branch) return null;
    try {
      return JSON.parse(branch) as SlateGame[];
    } catch {
      return null;
    }
  }
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as SlateGame[];
  } catch {
    return null;
  }
}

export function writeHistorySlate(dataRoot: string, dateYmd: string, games: SlateGame[]): string {
  const file = historySlateAbsPath(dataRoot, dateYmd);
  atomicWriteJsonSync(file, games);
  return file;
}