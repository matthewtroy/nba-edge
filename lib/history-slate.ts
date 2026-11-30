import fs from "fs";
import path from "path";
import { atomicWriteJsonSync } from "./atomic-json.js";
import type { SlateGame } from "./types.js";

export function historySlateAbsPath(dataRoot: string, dateYmd: string): string {
  return path.join(dataRoot, "history", dateYmd, "slate.json");
}

export function readHistorySlate(dataRoot: string, dateYmd: string): SlateGame[] | null {
  const p = historySlateAbsPath(dataRoot, dateYmd);
  if (!fs.existsSync(p)) return null;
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